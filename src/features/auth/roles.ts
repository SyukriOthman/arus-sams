import type { Role } from '@/types/database';

// Mobile is a field app. Ministry (superadmin) work stays on the web dashboard.
export const MOBILE_ROLES: Role[] = ['headmaster', 'asset_teacher', 'standard_teacher'];

export function normalizeRole(role: string | null | undefined): Role | null {
  const r = (role ?? '').toLowerCase().trim();
  return (['superadmin', 'headmaster', 'asset_teacher', 'standard_teacher'] as const).find((x) => x === r) ?? null;
}

export const canAudit = (role: Role | null | undefined) => role === 'headmaster' || role === 'asset_teacher';
export const canManageQr = (role: Role | null | undefined) => role === 'headmaster' || role === 'asset_teacher';
// Return an evacuated asset to its Home Room by scanning (rule R4).
export const canReturnAssets = (role: Role | null | undefined) => role === 'headmaster' || role === 'asset_teacher';
// PWA AssetMasterList `canEdit`: row actions (Generate QR, open Return Assets).
export const canEditAssets = canManageQr;
// PWA Sarawak_Refactoring DashboardHeader AUTHORIZED_ROLES: Force Sync and Confirm Evacuation.
export const canCommandEvacuation = (role: Role | null | undefined) => role === 'headmaster' || role === 'asset_teacher';
export const canForceSync = canCommandEvacuation;
// PWA AssetMasterList: only the Headmaster requests a disposal and sees the Disposal Requests tab.
// Only the Ministry approves or rejects it, on the web dashboard.
export const canRequestDisposal = (role: Role | null | undefined) => role === 'headmaster';

// Same landing tab per role as the PWA's useArusAuth.handleDemoLogin.
export function homeRouteFor(role: Role | null | undefined): '/assets' | '/school' {
  if (role === 'standard_teacher') return '/school';
  return '/assets';
}
