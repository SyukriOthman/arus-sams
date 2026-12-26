// Rules F24 (Protect in Place: warn before a Flood Move) and F21 (full Safe Zone: warn, but allow it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmFloodMove, protectInPlaceMessage } from '../src/features/evacuation/protectInPlace.ts';
import { readRoomSpace, spaceNote, spaceText } from '../src/features/move/capacity.ts';

const cupboard = { asset_name: 'Cupboard', is_movable: false, immovable_reason: 'Built in', home_location_id: null };

/** Fake popup that records every question. */
function popup(answer: boolean) {
  const asked: string[] = [];
  return {
    asked,
    ask: async (message: string) => {
      asked.push(message);
      return answer;
    },
  };
}

test('F24: a Protect-in-Place asset asks once, with its reason, and continues on "Move Anyway"', async () => {
  const { asked, ask } = popup(true);
  assert.equal(await confirmFloodMove(cupboard, ask), true);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /Cupboard/);
  assert.match(asked[0], /Reason: Built in/);
});

test('F24: Cancel stops the move', async () => {
  assert.equal(await confirmFloodMove(cupboard, popup(false).ask), false);
});

test('F24: no popup for a movable asset, or one that is already evacuated', async () => {
  const { asked, ask } = popup(false);
  assert.equal(await confirmFloodMove({ ...cupboard, is_movable: true }, ask), true);
  assert.equal(await confirmFloodMove({ ...cupboard, is_movable: null }, ask), true);
  assert.equal(await confirmFloodMove({ ...cupboard, home_location_id: 12 }, ask), true);
  assert.equal(asked.length, 0);
});

test('F24: an empty reason is left out of the message', () => {
  assert.doesNotMatch(protectInPlaceMessage({ ...cupboard, immovable_reason: null }), /Reason|null/);
  assert.doesNotMatch(protectInPlaceMessage({ ...cupboard, immovable_reason: '  ' }), /Reason/);
});

const safeZone = (maxCapacity: number | null) => ({ isSafeZone: true, maxCapacity });

test('F21: warns only when the Safe Zone is full or over its capacity', async () => {
  assert.equal((await readRoomSpace(safeZone(20), async () => 19))?.state, 'free');
  assert.equal((await readRoomSpace(safeZone(20), async () => 20))?.state, 'full');
  assert.equal((await readRoomSpace(safeZone(20), async () => 21))?.state, 'full');
  assert.equal((await readRoomSpace(safeZone(0), async () => 0))?.state, 'full');
});

test('F21: the scan result only mentions space when the asset went over the limit', async () => {
  assert.equal(spaceNote(await readRoomSpace(safeZone(20), async () => 20)), '');
  assert.match(spaceNote(await readRoomSpace(safeZone(20), async () => 21)), /21 of 20/);
  assert.equal(spaceNote(null), '');
});

test('F21: the count is read again for every asset, so scans from other phones are included', async () => {
  let inRoom = 18;
  const count = async () => inRoom;
  assert.equal(spaceText((await readRoomSpace(safeZone(20), count))!), '18 of 20 places used');
  inRoom += 2; // one scanned here, one on another phone
  assert.equal((await readRoomSpace(safeZone(20), count))?.state, 'full');
});

test('F21: a room that is not a Safe Zone, or has no capacity set, is not counted', async () => {
  const count = async (): Promise<number> => assert.fail('must not count');
  assert.equal(await readRoomSpace({ isSafeZone: false, maxCapacity: 1 }, count), null);
  assert.equal(await readRoomSpace(safeZone(null), count), null);
});

test('F21: a failed count never stops the move', async () => {
  const space = await readRoomSpace(safeZone(20), async () => {
    throw new Error('offline');
  });
  assert.equal(space?.state, 'unknown');
  assert.equal(spaceNote(space), '');
  assert.match(spaceText(space!), /could not be checked/i);
});
