import { decode } from 'base64-arraybuffer';
import { supabase } from '@/lib/supabase';
import { buildLocationPaths } from '@/lib/format';
import type { Asset } from '@/types/database';
import { buildDisposalRequest, DISPOSAL_BUCKET, disposalEvidencePath } from './disposal';
import { compressEvidencePhoto } from './evidencePhoto';

export type AssetListData = {
  assets: Asset[];
  locationPaths: Record<number, string>;
  lastUsage: Record<string, string>;
  schoolName: string;
};

// Port of loadMasterListData in PWA features/assets/AssetMasterList.jsx (Sarawak_Refactoring).
export async function fetchAssetListData(schoolId: string): Promise<AssetListData> {
  const [assetsRes, locRes, schoolRes] = await Promise.all([
    supabase.from('assets').select('*').eq('school_id', schoolId).order('created_at', { ascending: false }),
    supabase.from('locations').select('location_id, location_name, parent_location_id').eq('school_id', schoolId),
    supabase.from('schools').select('school_name').eq('school_id', schoolId).maybeSingle(),
  ]);
  if (assetsRes.error) throw assetsRes.error;

  const assets = (assetsRes.data ?? []) as Asset[];
  const locationPaths = buildLocationPaths(locRes.data ?? []);

  // Usage status comes from each asset's most recent audit record.
  const lastUsage: Record<string, string> = {};
  if (assets.length) {
    const { data } = await supabase
      .from('asset_inspection')
      .select('asset_id, usage_status, verified_at')
      .in(
        'asset_id',
        assets.map((a) => a.asset_id),
      )
      .order('verified_at', { ascending: false });
    (data ?? []).forEach((row: { asset_id: string; usage_status: string }) => {
      if (!lastUsage[row.asset_id]) lastUsage[row.asset_id] = row.usage_status;
    });
  }

  return { assets, locationPaths, lastUsage, schoolName: schoolRes.data?.school_name ?? '' };
}

/** Port of generateQrId in PWA hooks/useAssets.js. Format: {branch_code}-{00001}. */
export async function generateQrId(schoolId: string): Promise<{ qrId: string; newNumber: number }> {
  const { data: school, error } = await supabase
    .from('schools')
    .select('school_code, branch_code, last_qr_number')
    .eq('school_id', schoolId)
    .single();
  if (error || !school) throw new Error('Could not fetch school data for QR generation.');
  const code = school.branch_code || school.school_code;
  if (!code) throw new Error('School code not set. Contact your administrator.');
  const newNumber = (school.last_qr_number || 0) + 1;
  return { qrId: `${code}-${String(newNumber).padStart(5, '0')}`, newNumber };
}

/**
 * Port of generateAndSaveQR + incrementQrCounter in PWA hooks/useAssets.js.
 * `pngBase64` is the QR image rendered on the device (see QrImageRenderer).
 * Stored in the same bucket and path as the web app: asset-images/qr/{asset_id}.png
 */
export async function saveGeneratedQr(params: {
  schoolId: string;
  assetId: string;
  qrId: string;
  newNumber: number;
  pngBase64: string;
}) {
  const { schoolId, assetId, qrId, newNumber, pngBase64 } = params;

  // Safety check (PWA checkQrIdExists): never reuse an ID that is already taken.
  const { count } = await supabase.from('assets').select('*', { count: 'exact', head: true }).eq('qr_code_id', qrId);
  if ((count ?? 0) > 0) throw new Error(`QR ID ${qrId} is already in use. Try again.`);

  const fileName = `qr/${assetId.replace(/\//g, '-')}.png`;
  const { error: uploadError } = await supabase.storage
    .from('asset-images')
    .upload(fileName, decode(pngBase64), { contentType: 'image/png', upsert: true });
  if (uploadError) throw uploadError;

  const { data: urlData } = supabase.storage.from('asset-images').getPublicUrl(fileName);

  const { error: updateError } = await supabase
    .from('assets')
    .update({ qr_code_id: qrId, qr_code_url: urlData.publicUrl, qr_generated_at: new Date().toISOString() })
    .eq('asset_id', assetId);
  if (updateError) throw updateError;

  const { error: counterError } = await supabase.from('schools').update({ last_qr_number: newNumber }).eq('school_id', schoolId);
  if (counterError) throw counterError;
}

/** Realtime: PWA AssetMasterList listens for UPDATEs to this school's assets and reloads. */
export function subscribeAssetUpdates(schoolId: string, onChange: () => void) {
  const channel = supabase
    .channel(`assets-master-${schoolId}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'assets', filter: `school_id=eq.${schoolId}` }, () => onChange())
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Port of handleConfirmDisposalAction (mode "request") in PWA AssetMasterList.jsx, Headmaster only.
 * Uploads the evidence photo, then sends the request. The Ministry approves or rejects it on the web.
 */
export async function requestDisposal(params: {
  asset: Asset;
  schoolId: string;
  userId: string;
  remarks: string;
  photoUri: string;
}) {
  const { asset, schoolId, userId, remarks, photoUri } = params;
  const now = new Date();

  const bytes = await compressEvidencePhoto(photoUri);
  const path = disposalEvidencePath(schoolId, asset.asset_id, now);
  const { error: uploadError } = await supabase.storage
    .from(DISPOSAL_BUCKET)
    .upload(path, bytes, { cacheControl: '3600', contentType: 'image/jpeg', upsert: false });
  if (uploadError) throw new Error(`Photo upload failed: ${uploadError.message}`);
  const evidenceUrl = supabase.storage.from(DISPOSAL_BUCKET).getPublicUrl(path).data.publicUrl;

  // FIX vs PWA: only save if the status is still the one on screen, so an old list cannot
  // overwrite a newer status (for example a request the Ministry has already approved).
  const update = supabase
    .from('assets')
    .update(buildDisposalRequest({ userId, remarks, evidenceUrl, now }))
    .eq('asset_id', asset.asset_id);
  const { data, error } = await (asset.status == null ? update.is('status', null) : update.eq('status', asset.status)).select('asset_id');
  if (error) throw error;
  if (!data?.length) throw new Error('This asset was changed by someone else, or you cannot edit it. Refresh the list and try again.');
}

/** PWA handleReturnToHome: an evacuated asset is back in its original room. */
export async function returnAssetToHome(asset: Asset) {
  const { error } = await supabase
    .from('assets')
    .update({ location_id: asset.home_location_id, home_location_id: null })
    .eq('asset_id', asset.asset_id);
  if (error) throw error;
}
