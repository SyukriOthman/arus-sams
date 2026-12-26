import type { AssetCondition } from '@/types/database';
import { DISPOSAL_LOCKED_STATUSES, isDisposalLocked } from '../assets/status.ts';

// Rules for the asset status after an Audit.
// Kept free of Supabase so they can be tested in tests/audit.test.ts.

// Asset lifecycle status set after an audit (same mapping as the PWA).
export const STATUS_AFTER_AUDIT: Partial<Record<AssetCondition, string>> = {
  Good: 'Active',
  'Needs Maintenance': 'Under Maintenance',
  Damaged: 'Under Maintenance',
  Missing: 'Lost',
  // 'Recommended for Disposal' keeps the current status (disposal is approved on the web).
};

/** Supabase `.or()` filter for the status update. An empty status needs its own check: NOT IN never matches NULL. */
export const NOT_DISPOSAL_LOCKED = `status.is.null,status.not.in.(${DISPOSAL_LOCKED_STATUSES.map((s) => `"${s}"`).join(',')})`;

export type AuditStatusDeps = {
  /** Changes the status unless it is locked at that moment. False when nothing was changed. */
  updateStatus: (newStatus: string) => Promise<boolean>;
  readStatus: () => Promise<string | null>;
};

/**
 * Sets the asset status after an Audit is saved. Returns the disposal status that was kept, or null.
 * Never throws: the Audit is already saved, and an error would make the user submit it twice.
 * FIX vs PWA: the PWA overwrites 'Disposal Requested', 'Disposal Approved' and 'Disposed' (rule D4).
 */
export async function applyAuditStatus(
  condition: AssetCondition,
  scannedStatus: string | null,
  deps: AuditStatusDeps,
): Promise<string | null> {
  try {
    const newStatus = STATUS_AFTER_AUDIT[condition];
    if (newStatus && newStatus !== scannedStatus && (await deps.updateStatus(newStatus))) return null;
    // Read again: the status may have changed since the scan.
    const current = await deps.readStatus();
    return isDisposalLocked(current) ? current : null;
  } catch {
    return null;
  }
}
