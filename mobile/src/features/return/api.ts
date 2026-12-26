import { supabase } from '@/lib/supabase';
import { buildLocationPaths } from '@/lib/format';
import { findScannedRoom, isEvacuationActive, type MoveActor } from '@/features/move/api';
import { assertCanStartReturn, returnScannedAsset, type ReturnableAsset, type ReturnSession } from './rules';

// Data access for "Return Assets". Rules are in rules.ts.
const COLUMNS = 'asset_id, asset_name, qr_code_id, location_id, home_location_id';

export type ReturnOverview = { assets: ReturnableAsset[]; locationPaths: Record<number, string>; evacuationActive: boolean };

export async function fetchReturnOverview(schoolId: string): Promise<ReturnOverview> {
  const [assetsRes, locationsRes, evacuationActive] = await Promise.all([
    supabase.from('assets').select(COLUMNS).eq('school_id', schoolId).not('home_location_id', 'is', null),
    supabase.from('locations').select('location_id, location_name, parent_location_id').eq('school_id', schoolId),
    isEvacuationActive(schoolId),
  ]);
  if (assetsRes.error) throw assetsRes.error;
  if (locationsRes.error) throw locationsRes.error;
  return {
    assets: (assetsRes.data ?? []) as ReturnableAsset[],
    locationPaths: buildLocationPaths(locationsRes.data ?? []),
    evacuationActive,
  };
}

export async function startReturnSession(roomQr: string, actor: MoveActor): Promise<ReturnSession> {
  const [scanned, active] = await Promise.all([findScannedRoom(roomQr, actor.schoolId), isEvacuationActive(actor.schoolId)]);
  assertCanStartReturn(actor.role, active);
  return scanned;
}

/**
 * Puts the asset back in its Home Room. The database trigger sync_evacuation_order_on_asset_return
 * then marks its evacuation order as returned.
 * FIX vs PWA: only saves if the asset is still where it was when scanned, so a newer move is not overwritten.
 */
async function saveReturn(asset: ReturnableAsset): Promise<boolean> {
  const update = supabase
    .from('assets')
    .update({ location_id: asset.home_location_id, home_location_id: null })
    .eq('asset_id', asset.asset_id)
    .eq('home_location_id', asset.home_location_id!);
  const { data, error } = await (
    asset.location_id == null ? update.is('location_id', null) : update.eq('location_id', asset.location_id)
  ).select('asset_id');
  if (error) throw error;
  return Boolean(data?.length);
}

export function returnAsset(assetQr: string, session: ReturnSession, actor: MoveActor) {
  return returnScannedAsset(assetQr, session, {
    isEvacuationActive: () => isEvacuationActive(actor.schoolId),
    findAsset: async (qr) => {
      const { data, error } = await supabase
        .from('assets')
        .select(COLUMNS)
        .eq('qr_code_id', qr)
        .eq('school_id', actor.schoolId)
        .maybeSingle();
      if (error) throw error;
      return data as ReturnableAsset | null;
    },
    saveReturn,
  });
}
