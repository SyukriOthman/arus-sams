import { File } from 'expo-file-system';
import { supabase } from '@/lib/supabase';
import { buildLocationPaths, localDateString, localTimeString } from '@/lib/format';
import { isRoomQr } from '@/features/move/roomQr';
import type { AssetCondition, Staff, UsageStatus } from '@/types/database';
import { applyAuditStatus, NOT_DISPOSAL_LOCKED } from './rules';

export type AuditAsset = {
  asset_id: string;
  asset_name: string;
  registration_no: string | null;
  qr_code_id: string | null;
  category: string | null;
  status: string | null;
  csp_height: number | null;
  location_id: number | null;
  school_id: string;
};

export type RecentAudit = {
  asset_condition: string;
  usage_status: string;
  inspection_time: string;
  assets: { asset_name: string; qr_code_id: string | null } | null;
};

/** Port of lookupAsset in PWA MobileAudit.jsx. */
export async function lookupAssetByQr(qrValue: string): Promise<{ asset: AuditAsset; locationPath: string }> {
  if (isRoomQr(qrValue)) throw new Error('This is a room QR code. Scan the QR code on the asset instead.');
  const { data: found, error } = await supabase
    .from('assets')
    .select('asset_id, asset_name, registration_no, qr_code_id, category, status, csp_height, location_id, school_id')
    .eq('qr_code_id', qrValue)
    .maybeSingle();
  if (error || !found) {
    throw new Error(`No asset found with QR ID "${qrValue}". Check the ID or register the asset first.`);
  }
  // FIX vs PWA: only load the asset's own school locations, not every school's.
  const { data: locs } = await supabase
    .from('locations')
    .select('location_id, location_name, parent_location_id')
    .eq('school_id', found.school_id);
  const paths = buildLocationPaths(locs ?? []);
  const asset = found as AuditAsset;
  return { asset, locationPath: (asset.location_id != null && paths[asset.location_id]) || 'Unassigned' };
}

export type PhotoAttachment = { uri: string; mimeType: string };

/** Port of handleSubmit in PWA MobileAudit.jsx. */
export async function submitAudit(params: {
  asset: AuditAsset;
  staff: Staff;
  usageStatus: UsageStatus;
  condition: AssetCondition;
  remarks: string;
  followUp: string;
  photo: PhotoAttachment | null;
}) {
  const { asset, staff, usageStatus, condition, remarks, followUp, photo } = params;
  const now = new Date();
  // FIX vs PWA: local date/time instead of UTC (audits before 8am were filed under yesterday).
  const inspectionDate = localDateString(now);
  const inspectionTime = localTimeString(now);

  let photoUrl: string | null = null;
  if (photo) {
    try {
      const ext = photo.mimeType.includes('png') ? 'png' : 'jpg';
      const path = `audit/${asset.asset_id.replace(/\//g, '-')}-${now.getTime()}.${ext}`;
      const bytes = await new File(photo.uri).arrayBuffer();
      const { error: upErr } = await supabase.storage.from('asset-images').upload(path, bytes, { contentType: photo.mimeType });
      if (!upErr) {
        photoUrl = supabase.storage.from('asset-images').getPublicUrl(path).data.publicUrl;
      }
    } catch {
      // Same as the PWA: a failed photo upload does not block the audit record.
    }
  }

  const { error: insErr } = await supabase.from('asset_inspection').insert([
    {
      asset_id: asset.asset_id,
      staff_id: staff.id,
      session_id: null,
      asset_condition: condition,
      usage_status: usageStatus,
      is_submerged: false,
      inspection_date: inspectionDate,
      inspection_time: inspectionTime,
      inspector_name: staff.full_name || 'Unknown',
      remarks: remarks.trim() || null,
      follow_up_action: followUp.trim() || null,
      image_url: photoUrl,
      verified_at: now.toISOString(),
    },
  ]);
  if (insErr) throw insErr;

  // FIX vs PWA: the database checks the status while updating, so a disposal status is never overwritten,
  // even if it was set after the scan.
  const keptStatus = await applyAuditStatus(condition, asset.status, {
    updateStatus: async (newStatus) => {
      const { data } = await supabase
        .from('assets')
        .update({ status: newStatus })
        .eq('asset_id', asset.asset_id)
        .or(NOT_DISPOSAL_LOCKED)
        .select('asset_id');
      return Boolean(data?.length);
    },
    readStatus: async () => {
      const { data } = await supabase.from('assets').select('status').eq('asset_id', asset.asset_id).maybeSingle();
      return data?.status ?? null;
    },
  });

  try {
    await supabase.from('log_history').insert([
      {
        asset_id: asset.asset_id,
        staff_id: staff.id,
        log_details: `Audit: Condition=${condition}, Usage=${usageStatus}`,
        log_timestamp: now.toISOString(),
      },
    ]);
  } catch {
    // Logging failure does not block the audit (same as the PWA).
  }

  return { inspectionDate, inspectionTime, photoUploaded: !!photoUrl, keptStatus };
}

/** Port of fetchRecentAudits in PWA MobileAudit.jsx (this user's audits today, latest 8). */
export async function fetchTodaysAudits(staffId: string): Promise<RecentAudit[]> {
  const { data } = await supabase
    .from('asset_inspection')
    .select('asset_condition, usage_status, inspection_time, assets(asset_name, qr_code_id)')
    .eq('staff_id', staffId)
    .gte('inspection_date', localDateString())
    .order('verified_at', { ascending: false })
    .limit(8);
  return (data ?? []) as unknown as RecentAudit[];
}

/** Report MNFR16: remove the local copy of an audit photo once it is no longer needed. */
export function deleteLocalPhoto(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Ignore: the file lives in the app cache, which the OS clears anyway.
  }
}
