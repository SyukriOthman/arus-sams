import type { AssetCondition, UsageStatus } from '@/types/database';
import { colors } from '@/theme/colors';

// Same options and Malay labels as PWA pages/MobileAudit.jsx (KEW.PA inspection fields).
export const CONDITIONS: {
  value: AssetCondition;
  label: string;
  desc: string;
  border: string;
  bg: string;
  text: string;
  dot: string;
}[] = [
  { value: 'Good', label: 'Good', desc: 'Baik', border: colors.green400, bg: colors.green50, text: colors.green700, dot: colors.green500 },
  { value: 'Needs Maintenance', label: 'Needs Maintenance', desc: 'Perlu Penyelenggaraan', border: colors.yellow400, bg: colors.yellow50, text: colors.yellow700, dot: colors.yellow500 },
  { value: 'Damaged', label: 'Damaged', desc: 'Rosak', border: colors.red400, bg: colors.red50, text: colors.red700, dot: colors.red500 },
  { value: 'Missing', label: 'Missing', desc: 'Hilang', border: colors.orange400, bg: colors.orange50, text: colors.orange700, dot: colors.orange500 },
  { value: 'Recommended for Disposal', label: 'For Disposal', desc: 'Dicadang Pelupusan', border: colors.slate400, bg: colors.slate50, text: colors.slate600, dot: colors.slate400 },
];

export const USAGE_OPTIONS: { value: UsageStatus; label: string; desc: string; dot: string }[] = [
  { value: 'In Use', label: 'In Use', desc: 'Sedang Digunakan', dot: colors.green500 },
  { value: 'Not In Use', label: 'Not In Use', desc: 'Tidak Digunakan', dot: colors.slate300 },
];

export const CONDITION_BADGE: Record<string, { bg: string; text: string }> = {
  Good: { bg: colors.green100, text: colors.green700 },
  'Needs Maintenance': { bg: colors.yellow100, text: colors.yellow700 },
  Damaged: { bg: colors.red100, text: colors.red700 },
  Missing: { bg: colors.orange100, text: colors.orange700 },
  'Recommended for Disposal': { bg: colors.slate100, text: colors.slate600 },
};

export const conditionDot = (c?: string | null) =>
  CONDITIONS.find((x) => x.value === c)?.dot ?? colors.slate400;

// Asset lifecycle status set after an audit (same mapping as the PWA).
export const STATUS_AFTER_AUDIT: Partial<Record<AssetCondition, string>> = {
  Good: 'Active',
  'Needs Maintenance': 'Under Maintenance',
  Damaged: 'Under Maintenance',
  Missing: 'Lost',
  // 'Recommended for Disposal' keeps the current status (disposal is approved on the web).
};
