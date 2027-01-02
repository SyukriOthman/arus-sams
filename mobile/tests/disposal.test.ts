// Disposal rules D1 and D2: only the Headmaster requests, only the Ministry approves (on the web).
// Run with `npm test` (Node's built-in test runner, no extra package).
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Asset, Role } from '../src/types/database';
import { canEditAssets, canManageQr, canRequestDisposal } from '../src/features/auth/roles.ts';
import { isDisposalOpen, isEligibleForDisposal, matchesTab, statusVariant, tabsFor } from '../src/features/assets/status.ts';
import { buildDisposalRequest, disposalEvidencePath, validateDisposalRequest } from '../src/features/assets/disposal.ts';

const asset = (status: string | null) => ({ asset_id: 'a1', asset_name: 'Projector', status }) as Asset;

test('only the Headmaster can request a disposal', () => {
  assert.equal(canRequestDisposal('headmaster'), true);
  for (const role of ['asset_teacher', 'standard_teacher', 'superadmin', null, undefined] as (Role | null | undefined)[]) {
    assert.equal(canRequestDisposal(role), false, String(role));
  }
});

test('Asset Teachers keep Return to Home Room and Generate QR', () => {
  assert.equal(canEditAssets('asset_teacher'), true);
  assert.equal(canManageQr('asset_teacher'), true);
  assert.equal(canEditAssets('standard_teacher'), false);
});

test('an asset already in the disposal process, disposed or lost cannot be requested', () => {
  for (const s of ['Disposal Requested', 'Disposal Approved', 'Disposed', 'Lost']) assert.equal(isEligibleForDisposal(s), false, s);
  for (const s of ['Active', 'Audit Requested', 'Disposal Rejected', 'Under Maintenance', 'Broken', null]) assert.equal(isEligibleForDisposal(s), true, String(s));
});

test('requested and approved assets are both open disposals (tab and Disposal Req count)', () => {
  for (const s of ['Disposal Requested', 'Disposal Approved']) {
    assert.equal(isDisposalOpen(s), true, s);
    assert.equal(matchesTab(asset(s), 'Disposal Requests'), true, s);
    assert.equal(matchesTab(asset(s), 'Disposed'), false, s);
    assert.equal(matchesTab(asset(s), 'Operational'), false, s);
  }
  for (const s of ['Active', 'Disposed', 'Lost', null]) assert.equal(matchesTab(asset(s), 'Disposal Requests'), false, String(s));
});

test('only the Headmaster sees the Disposal Requests tab', () => {
  assert.equal(tabsFor('headmaster').includes('Disposal Requests'), true);
  assert.equal(tabsFor('asset_teacher').includes('Disposal Requests'), false);
  assert.equal(tabsFor('standard_teacher').includes('Disposal Requests'), false);
});

test('Disposed and Lost are separate tabs, like the web', () => {
  for (const role of ['headmaster', 'asset_teacher', 'standard_teacher'] as Role[]) {
    assert.deepEqual(tabsFor(role).slice(-2), ['Disposed', 'Lost'], role);
  }
  assert.equal(matchesTab(asset('Disposed'), 'Disposed'), true);
  assert.equal(matchesTab(asset('Lost'), 'Disposed'), false);
  assert.equal(matchesTab(asset('Lost'), 'Lost'), true);
  assert.equal(matchesTab(asset('Disposed'), 'Lost'), false);
});

test('status badges match the web', () => {
  assert.equal(statusVariant('Disposal Approved'), 'success');
  assert.equal(statusVariant('Disposal Requested'), 'brand');
  assert.equal(statusVariant('Disposal Rejected'), 'danger');
  assert.equal(statusVariant('Disposed'), 'danger');
});

test('a request needs a comment and a photo', () => {
  assert.match(validateDisposalRequest('', true) ?? '', /comment is required/i);
  assert.match(validateDisposalRequest('   ', true) ?? '', /comment is required/i);
  assert.match(validateDisposalRequest('Rosak teruk', false) ?? '', /photo is required/i);
  assert.equal(validateDisposalRequest('Rosak teruk', true), null);
});

test('a request saves the same fields as the web and never approves or disposes', () => {
  const now = new Date('2026-12-25T02:00:00.000Z');
  assert.deepEqual(buildDisposalRequest({ userId: 'u1', remarks: '  Rosak teruk ', evidenceUrl: 'https://x/p.jpg', now }), {
    status: 'Disposal Requested',
    disposal_requested_by: 'u1',
    disposal_requested_at: '2026-12-25T02:00:00.000Z',
    disposal_approved_by: null,
    disposal_approved_at: null,
    disposal_remarks: 'Rosak teruk',
    disposal_evidence_url: 'https://x/p.jpg',
  });
});

test('evidence photos are saved in the school folder, like the web', () => {
  const now = new Date(1000);
  assert.equal(disposalEvidencePath('s1', 'a1', now), 's1/a1-1000.jpg');
  assert.equal(disposalEvidencePath('s1', 'KPM/01/2', now), 's1/KPM-01-2-1000.jpg');
});
