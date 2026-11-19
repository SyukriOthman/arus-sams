import type { BadgeVariant } from '@/components/ui/Badge';
import type { Asset } from '@/types/database';

// Status groupings from PWA AssetMasterList.jsx / AssetAnalytics.jsx.
export const TABS = ['All', 'Operational', 'Pending Action', 'In Repair', 'Written Off'] as const;
export type Tab = (typeof TABS)[number];

export const isOperational = (s?: string | null) => s === 'Active';
export const isPending = (s?: string | null) => s === 'Audit Requested' || s === 'Disposal Requested';
export const isInRepair = (s?: string | null) => s === 'Under Maintenance' || s === 'Broken';
export const isWrittenOff = (s?: string | null) => s === 'Lost' || s === 'Disposed';

export function matchesTab(asset: Asset, tab: Tab): boolean {
  switch (tab) {
    case 'All':
      return true;
    case 'Operational':
      return isOperational(asset.status);
    case 'Pending Action':
      return isPending(asset.status);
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
