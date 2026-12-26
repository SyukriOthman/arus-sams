// Return rules R1 to R4: list the evacuated assets, scan the room then the asset, and save only in the Home Room.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Role } from '../src/types/database';
import { canReturnAssets } from '../src/features/auth/roles.ts';
import {
  assertCanStartReturn,
  listAssetsToReturn,
  returnScannedAsset,
  type ReturnableAsset,
  type ReturnDeps,
  type ReturnSession,
} from '../src/features/return/rules.ts';

const LAB = 12;
const HALL = 20;
const session: ReturnSession = {
  room: { locationId: LAB, name: 'Lab', path: 'Block A › Lab', isSafeZone: false },
  locationPaths: { [LAB]: 'Block A › Lab', [HALL]: 'Block B › Hall' },
};
const projector: ReturnableAsset = {
  asset_id: 'a1',
  asset_name: 'Projector',
  qr_code_id: 'YBA1346-00001',
  location_id: HALL,
  home_location_id: LAB,
};

/** Fake data access that records every save. */
function fake(asset: ReturnableAsset | null, opts: { active?: boolean; saved?: boolean } = {}) {
  const saves: ReturnableAsset[] = [];
  const deps: ReturnDeps = {
    isEvacuationActive: async () => opts.active ?? false,
    findAsset: async (qr) => (asset?.qr_code_id === qr ? asset : null),
    saveReturn: async (a) => {
      saves.push(a);
      return opts.saved ?? true;
    },
  };
  return { deps, saves };
}

test('R4: only the Headmaster and Asset Teachers can return assets', () => {
  assert.equal(canReturnAssets('headmaster'), true);
  assert.equal(canReturnAssets('asset_teacher'), true);
  for (const role of ['standard_teacher', 'superadmin', null, undefined] as (Role | null | undefined)[]) {
    assert.equal(canReturnAssets(role), false, String(role));
    assert.throws(() => assertCanStartReturn(role, false), /Only the Headmaster/, String(role));
  }
});

test('returning cannot start while an evacuation is active', () => {
  assert.throws(() => assertCanStartReturn('headmaster', true), /evacuation is still active/i);
  assert.doesNotThrow(() => assertCanStartReturn('headmaster', false));
  assert.doesNotThrow(() => assertCanStartReturn('asset_teacher', false));
});

test('R1: the list has every asset with a Temporary Location and shows its Home Room', () => {
  const chair = { ...projector, asset_id: 'a2', asset_name: 'Chair', home_location_id: null };
  const list = listAssetsToReturn([projector, chair], session.locationPaths);
  assert.equal(list.length, 1);
  assert.equal(list[0].homePath, 'Block A › Lab');
  assert.equal(list[0].currentPath, 'Block B › Hall');
});

test('R1: assets of the scanned room come first, then by name', () => {
  const make = (id: string, name: string, home: number) => ({ ...projector, asset_id: id, asset_name: name, home_location_id: home });
  const list = listAssetsToReturn([make('1', 'Amp', HALL), make('2', 'Tablet', LAB), make('3', 'Laptop', LAB)], session.locationPaths, LAB);
  assert.deepEqual(list.map((a) => a.asset_name), ['Laptop', 'Tablet', 'Amp']);
  assert.deepEqual(list.map((a) => a.belongsHere), [true, true, false]);
});

test('R1: an asset whose Home Room no longer exists stays in the list without a path', () => {
  const list = listAssetsToReturn([{ ...projector, home_location_id: 99 }], session.locationPaths);
  assert.equal(list.length, 1);
  assert.equal(list[0].homePath, null);
});

test('R3: the right room completes the Return', async () => {
  const { deps, saves } = fake(projector);
  const res = await returnScannedAsset('YBA1346-00001', session, deps);
  assert.deepEqual(saves, [projector]);
  assert.equal(res.assetName, 'Projector');
  assert.match(res.note, /Returned to Lab/);
});

test('R3: the wrong room shows the correct Home Room and saves nothing', async () => {
  const { deps, saves } = fake({ ...projector, location_id: LAB, home_location_id: HALL });
  await assert.rejects(returnScannedAsset('YBA1346-00001', session, deps), /Wrong room.*Projector.*Block B › Hall/);
  assert.equal(saves.length, 0);
});

test('an asset recorded in its own Home Room but still marked evacuated can be returned', async () => {
  const { deps, saves } = fake({ ...projector, location_id: LAB });
  await returnScannedAsset('YBA1346-00001', session, deps);
  assert.equal(saves.length, 1);
});

test('nothing is saved for scans that cannot be a Return', async () => {
  const cases: [string, ReturnableAsset | null, string, { active?: boolean }, RegExp][] = [
    ['room QR in step 2', projector, 'YBA1346-LOC-00012', {}, /room QR code/],
    ['unknown asset', null, 'YBA1346-00099', {}, /No asset with QR ID/],
    ['not evacuated', { ...projector, home_location_id: null }, 'YBA1346-00001', {}, /not in a Temporary Location/],
    ['Home Room is gone', { ...projector, home_location_id: 99 }, 'YBA1346-00001', {}, /Home Room of Projector was not found/],
    ['evacuation started again', projector, 'YBA1346-00001', { active: true }, /evacuation is still active/i],
  ];
  for (const [name, asset, qr, opts, message] of cases) {
    const { deps, saves } = fake(asset, opts);
    await assert.rejects(returnScannedAsset(qr, session, deps), message, name);
    assert.equal(saves.length, 0, name);
  }
});

test('a Return that changed nothing in the database is reported, not shown as done', async () => {
  const { deps } = fake(projector, { saved: false });
  await assert.rejects(returnScannedAsset('YBA1346-00001', session, deps), /changed by someone else/);
});

test('a failed evacuation check stops the Return', async () => {
  const { deps, saves } = fake(projector);
  deps.isEvacuationActive = async () => {
    throw new Error('offline');
  };
  await assert.rejects(returnScannedAsset('YBA1346-00001', session, deps), /offline/);
  assert.equal(saves.length, 0);
});
