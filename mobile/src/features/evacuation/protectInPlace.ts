import type { Asset } from '@/types/database';

// Rule F24: a Protect-in-Place asset (is_movable = false) stays in its room during a flood. It can still be
// moved, but only after a warning. Kept free of Supabase and React Native for tests/evacuation.test.ts.

export type FloodMovable = Pick<Asset, 'asset_name' | 'is_movable' | 'immovable_reason' | 'home_location_id'>;

export function protectInPlaceMessage({ asset_name, immovable_reason }: Pick<FloodMovable, 'asset_name' | 'immovable_reason'>) {
  const reason = immovable_reason?.trim();
  return `${asset_name} is marked to stay in its room during a flood.${reason ? ` Reason: ${reason}.` : ''} Move it anyway?`;
}

/** True when the Flood Move may continue. An asset that is already evacuated is not asked about again. */
export async function confirmFloodMove(asset: FloodMovable, ask: (message: string) => Promise<boolean>): Promise<boolean> {
  if (asset.is_movable !== false || asset.home_location_id != null) return true;
  return ask(protectInPlaceMessage(asset));
}
