// Audit rule D4: an Audit never changes the status of an asset in the disposal process or already disposed of.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AssetCondition } from '../src/types/database';
import { DISPOSAL_LOCKED_STATUSES, isDisposalLocked } from '../src/features/assets/status.ts';
import { applyAuditStatus, NOT_DISPOSAL_LOCKED, type AuditStatusDeps } from '../src/features/audit/rules.ts';

const LOCKED = ['Disposal Requested', 'Disposal Approved', 'Disposed'];
const OTHERS = ['Active', 'Safe', 'Audit Requested', 'Under Maintenance', 'Broken', 'Lost', null];
const RESULTS: [AssetCondition, string | null][] = [
  ['Good', 'Active'],
  ['Needs Maintenance', 'Under Maintenance'],
  ['Damaged', 'Under Maintenance'],
  ['Missing', 'Lost'],
  ['Recommended for Disposal', null], // keeps the current status
];

/** Fake database row. Like the real update, it refuses when the status at that moment is locked. */
function fake(statusNow: string | null) {
  const row = { status: statusNow };
  const deps: AuditStatusDeps = {
    updateStatus: async (next) => {
      if (isDisposalLocked(row.status)) return false;
      row.status = next;
      return true;
    },
    readStatus: async () => row.status,
  };
  return { row, deps };
}

test('exactly the three disposal statuses are locked', () => {
  assert.deepEqual([...DISPOSAL_LOCKED_STATUSES], LOCKED);
  for (const s of LOCKED) assert.equal(isDisposalLocked(s), true, s);
  for (const s of OTHERS) assert.equal(isDisposalLocked(s), false, String(s));
});

test('the database filter refuses the locked statuses and still accepts an empty status', () => {
  assert.equal(NOT_DISPOSAL_LOCKED, 'status.is.null,status.not.in.("Disposal Requested","Disposal Approved","Disposed")');
});

test('D4: every audit result keeps a locked status and reports it', async () => {
  for (const status of LOCKED) {
    for (const [condition] of RESULTS) {
      const { row, deps } = fake(status);
      assert.equal(await applyAuditStatus(condition, status, deps), status, `${status} / ${condition}`);
      assert.equal(row.status, status, `${status} / ${condition}`);
    }
  }
});

test('all other statuses, including empty, change as before', async () => {
  for (const status of OTHERS) {
    for (const [condition, expected] of RESULTS) {
      const { row, deps } = fake(status);
      assert.equal(await applyAuditStatus(condition, status, deps), null, `${status} / ${condition}`);
      assert.equal(row.status, expected ?? status, `${status} / ${condition}`);
    }
  }
});

test('approved by the Ministry after the scan: the new status is kept and reported', async () => {
  for (const scanned of ['Disposal Requested', 'Active']) {
    for (const [condition] of RESULTS) {
      const { row, deps } = fake('Disposal Approved');
      assert.equal(await applyAuditStatus(condition, scanned, deps), 'Disposal Approved', `${scanned} / ${condition}`);
      assert.equal(row.status, 'Disposal Approved');
    }
  }
});

test('rejected by the Ministry after the scan: the audit updates the status', async () => {
  const { row, deps } = fake('Active');
  assert.equal(await applyAuditStatus('Damaged', 'Disposal Requested', deps), null);
  assert.equal(row.status, 'Under Maintenance');
});

test('the saved audit does not fail when the status cannot be updated or read', async () => {
  const offline = async () => {
    throw new Error('Network request failed');
  };
  assert.equal(await applyAuditStatus('Good', 'Disposal Approved', { updateStatus: async () => false, readStatus: offline }), null);
  assert.equal(await applyAuditStatus('Good', 'Lost', { updateStatus: offline, readStatus: offline }), null);
});
