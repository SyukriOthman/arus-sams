import type { BadgeVariant } from '@/components/ui/Badge';
import type { Asset, Role } from '@/types/database';

// Status groupings from PWA AssetMasterList.jsx / AssetAnalytics.jsx (Sarawak_Refactoring).
export type Tab = 'All' | 'Operational' | 'Evacuated' | 'Request for Audit' | 'Disposal Requests' | 'In Repair' | 'Written Off';

/** Tabs per role. Only the Headmaster gets "Disposal Requests" (inserted at index 4, as in the PWA). */
export function tabsFor(role: Role | null | undefined): Tab[] {
  const base: Tab[] = ['All', 'Operational', 'Evacuated', 'Request for Audit', 'In Repair', 'Written Off'];
  if (role === 'headmaster') base.splice(4, 0, 'Disposal Requests');
  return base;
}

export const isOperational = (s?: string | null) => s === 'Active';
export const isAuditRequested = (s?: string | null) => s === 'Audit Requested';
export const isDisposalRequested = (s?: string | null) => s === 'Disposal Requested';
export const isPending = (s?: string | null) => isAuditRequested(s) || isDisposalRequested(s);
export const isInRepair = (s?: string | null) => s === 'Under Maintenance' || s === 'Broken';
export const isWrittenOff = (s?: string | null) => s === 'Lost' || s === 'Disposed';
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
      return isDisposalRequested(asset.status);
    case 'In Repair':
      return isInRepair(asset.status);
    case 'Written Off':
      return isWrittenOff(asset.status);
  }
}

export function statusVariant(status?: string | null): BadgeVariant {
  if (isOperational(status)) return 'success';
  if (isPending(status)) return 'brand';
  if (isInRepair(status)) return 'warning';
  if (isWrittenOff(status)) return 'danger';
  return 'neutral';
}

/** PWA: the Request Disposal action is hidden once disposal is requested or the asset is written off. */
export const canRequestDisposal = (s?: string | null) => s !== 'Disposal Requested' && s !== 'Disposed' && s !== 'Lost';
