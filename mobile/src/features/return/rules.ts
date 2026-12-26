import type { Asset, Role } from '@/types/database';
import type { ScannedRoom } from '../move/api';
import { canReturnAssets } from '../auth/roles.ts';
import { isRoomQr } from '../move/roomQr.ts';

// Rules for Return: bring an asset from its Temporary Location back to its Home Room.
// Kept free of Supabase so they can be tested in tests/return.test.ts.

export type ReturnableAsset = Pick<Asset, 'asset_id' | 'asset_name' | 'qr_code_id' | 'location_id'> & {
  home_location_id: number | null;
};

export type ReturnListItem = ReturnableAsset & {
  currentPath: string | null;
  /** Null when the Home Room is not in the school's locations. */
  homePath: string | null;
  /** The scanned room is this asset's Home Room. */
  belongsHere: boolean;
};

export type ReturnSession = ScannedRoom;

export type ReturnDeps = {
  isEvacuationActive: () => Promise<boolean>;
  findAsset: (assetQr: string) => Promise<ReturnableAsset | null>;
  /** Saves the Return. False when the asset was changed after it was read. */
  saveReturn: (asset: ReturnableAsset) => Promise<boolean>;
};

const EVACUATION_ACTIVE = 'A flood evacuation is still active. Assets can be returned after it ends.';

export function assertCanStartReturn(role: Role | null | undefined, evacuationActive: boolean) {
  if (!canReturnAssets(role)) throw new Error('Only the Headmaster and Asset Teachers can return assets.');
  if (evacuationActive) throw new Error(EVACUATION_ACTIVE);
}

/** Every asset with a Temporary Location. Assets of the scanned room come first, then by name. */
export function listAssetsToReturn(
  assets: ReturnableAsset[],
  locationPaths: Record<number, string>,
  roomId: number | null = null,
): ReturnListItem[] {
  return assets
    .filter((a) => a.home_location_id != null)
    .map((a) => ({
      ...a,
      currentPath: a.location_id != null ? (locationPaths[a.location_id] ?? null) : null,
      homePath: locationPaths[a.home_location_id!] ?? null,
      belongsHere: a.home_location_id === roomId,
    }))
    .sort((a, b) => Number(b.belongsHere) - Number(a.belongsHere) || a.asset_name.localeCompare(b.asset_name));
}

/** Completes the Return when the scanned room is the asset's Home Room. Otherwise throws and saves nothing. */
export async function returnScannedAsset(assetQr: string, { room, locationPaths }: ReturnSession, deps: ReturnDeps) {
  if (isRoomQr(assetQr)) throw new Error('That is a room QR code. Tap "Change Room" to return assets to another room.');

  // Checked at every scan: an evacuation can start while assets are being returned.
  const [active, asset] = await Promise.all([deps.isEvacuationActive(), deps.findAsset(assetQr)]);
  if (active) throw new Error(EVACUATION_ACTIVE);
  if (!asset) throw new Error(`No asset with QR ID "${assetQr}" in your school.`);
  if (asset.home_location_id == null) throw new Error(`${asset.asset_name} is not in a Temporary Location, so it does not need a Return.`);

  const homePath = locationPaths[asset.home_location_id];
  if (!homePath) {
    throw new Error(`The Home Room of ${asset.asset_name} was not found. Check its location on the web dashboard. Nothing was saved.`);
  }
  if (asset.home_location_id !== room.locationId) {
    throw new Error(`Wrong room. ${asset.asset_name} belongs in ${homePath}. Nothing was saved.`);
  }
  if (!(await deps.saveReturn(asset))) {
    throw new Error(`${asset.asset_name} was changed by someone else, or you cannot edit it. Scan it again.`);
  }
  return { assetName: asset.asset_name, qrId: assetQr, note: `Returned to ${room.name}` };
}
