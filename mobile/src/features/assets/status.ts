import type { BadgeVariant } from '@/components/ui/Badge';
import type { Asset, Role } from '@/types/database';

// Status groupings from PWA AssetMasterList.jsx / AssetAnalytics.jsx (Sarawak_Refactoring).
export type Tab = 'All' | 'Operational' | 'Evacuated' | 'Request for Audit' | 'Disposal Requests' | 'In Repair' | 'Disposed' | 'Lost';

/** Tabs per role. Only the Headmaster gets "Disposal Requests" (inserted at index 4, as in the PWA). */
export function tabsFor(role: Role | null | undefined): Tab[] {
  const base: Tab[] = ['All', 'Operational', 'Evacuated', 'Request for Audit', 'In Repair', 'Disposed', 'Lost'];
  if (role === 'headmaster') base.splice(4, 0, 'Disposal Requests');
  return base;
}

export const isOperational = (s?: string | null) => s === 'Active';
export const isAuditRequested = (s?: string | null) => s === 'Audit Requested';
export const isDisposalRequested = (s?: string | null) => s === 'Disposal Requested';
/** Approved by the Ministry; the Headmaster still has to dispose of it (on the web for now). */
export const isDisposalApproved = (s?: string | null) => s === 'Disposal Approved';
export const isDisposalRejected = (s?: string | null) => s === 'Disposal Rejected';
/** In the disposal process: waiting for the Ministry, or approved but not disposed of yet. */
export const isDisposalOpen = (s?: string | null) => isDisposalRequested(s) || isDisposalApproved(s);
export const isPending = (s?: string | null) => isAuditRequested(s) || isDisposalRequested(s);
export const isInRepair = (s?: string | null) => s === 'Under Maintenance' || s === 'Broken';
export const isDisposed = (s?: string | null) => s === 'Disposed';
/** An Audit never changes these statuses (rule D4). */
export const DISPOSAL_LOCKED_STATUSES = ['Disposal Requested', 'Disposal Approved', 'Disposed'] as const;
export const isDisposalLocked = (s?: string | null) => isDisposalOpen(s) || isDisposed(s);
export const isLost = (s?: string | null) => s === 'Lost';
export const isWrittenOff = (s?: string | null) => isLost(s) || isDisposed(s);
/** Asset moved to a safe zone by an evacuation (its original room is kept in home_location_id). */
export const isEvacuated = (a: Asset) => Boolean(a.home_location_id);

export function matchesTab(asset: Asset, tab: Tab): boolean {
  switch (tab) {
    case 'All':
      return true;
    case 'Operational':
      return isOperational(asset.status);
    case 'Evacuated':
      return isEvacuated(asset);
    case 'Request for Audit':
      return isAuditRequested(asset.status);
    case 'Disposal Requests':
      return isDisposalOpen(asset.status);
    case 'In Repair':
      return isInRepair(asset.status);
    case 'Disposed':
      return isDisposed(asset.status);
    case 'Lost':
      return isLost(asset.status);
  }
}

export function statusVariant(status?: string | null): BadgeVariant {
  if (isOperational(status) || isDisposalApproved(status)) return 'success';
  if (isPending(status)) return 'brand';
  if (isInRepair(status)) return 'warning';
  if (isWrittenOff(status) || isDisposalRejected(status)) return 'danger';
  return 'neutral';
}

/** PWA: Request Disposal is hidden once disposal is requested or approved, or the asset is written off. */
export const isEligibleForDisposal = (s?: string | null) => !isDisposalOpen(s) && !isWrittenOff(s);
