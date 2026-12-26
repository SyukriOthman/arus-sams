// Rule F21: warn when a Safe Zone is full, but never block the scan. Counted like generate_evacuation_plan:
// every asset recorded in the room, against locations.max_capacity. Tested in tests/evacuation.test.ts.

export type RoomSpace = { used: number; capacity: number; state: 'free' | 'full' } | { state: 'unknown' };

/** Null when there is nothing to warn about: not a Safe Zone, or no capacity set. Never throws. */
export async function readRoomSpace(
  room: { isSafeZone: boolean; maxCapacity?: number | null },
  countAssets: () => Promise<number>,
): Promise<RoomSpace | null> {
  if (!room.isSafeZone || room.maxCapacity == null) return null;
  try {
    const used = await countAssets();
    return { used, capacity: room.maxCapacity, state: used >= room.maxCapacity ? 'full' : 'free' };
  } catch {
    return { state: 'unknown' };
  }
}

export const spaceText = (space: RoomSpace) =>
  space.state === 'unknown'
    ? 'The space in this room could not be checked. You can still scan assets here.'
    : `${space.used} of ${space.capacity} places used`;

/** Added to the scan result when the asset went over the limit. */
export const spaceNote = (space: RoomSpace | null) =>
  space && space.state !== 'unknown' && space.used > space.capacity ? ` · Safe Zone over its limit (${space.used} of ${space.capacity})` : '';
