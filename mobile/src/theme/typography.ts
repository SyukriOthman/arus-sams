import { Platform, type TextStyle } from 'react-native';
import {
  DMSans_400Regular,
  DMSans_400Regular_Italic,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
  DMSans_800ExtraBold,
  DMSans_900Black,
} from '@expo-google-fonts/dm-sans';
import { Sora_300Light, Sora_400Regular, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';

// Port of the PWA Sarawak_Refactoring theme tokens (src/index.css):
//   --font-sans: 'DM Sans'  (UI and body text)
//   --font-display: 'Sora'  (h1, h2, h3 and .font-display)
export const FONT_ASSETS = {
  DMSans_400Regular,
  DMSans_400Regular_Italic,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
  DMSans_800ExtraBold,
  DMSans_900Black,
  Sora_300Light,
  Sora_400Regular,
  Sora_600SemiBold,
  Sora_700Bold,
  Sora_800ExtraBold,
};

export type FontKind = 'sans' | 'display';

const SANS: Record<string, string> = {
  '100': 'DMSans_400Regular',
  '200': 'DMSans_400Regular',
  '300': 'DMSans_400Regular',
  '400': 'DMSans_400Regular',
  '500': 'DMSans_500Medium',
  '600': 'DMSans_600SemiBold',
  '700': 'DMSans_700Bold',
  '800': 'DMSans_800ExtraBold',
  '900': 'DMSans_900Black',
};

const DISPLAY: Record<string, string> = {
  '100': 'Sora_300Light',
  '200': 'Sora_300Light',
  '300': 'Sora_300Light',
  '400': 'Sora_400Regular',
  '500': 'Sora_400Regular',
  '600': 'Sora_600SemiBold',
  '700': 'Sora_700Bold',
  '800': 'Sora_800ExtraBold',
  '900': 'Sora_800ExtraBold',
};

function weightKey(weight: TextStyle['fontWeight']): string {
  if (weight == null || weight === 'normal') return '400';
  if (weight === 'bold') return '700';
  const n = typeof weight === 'number' ? weight : parseInt(String(weight), 10);
  return Number.isFinite(n) ? String(Math.min(900, Math.max(100, Math.round(n / 100) * 100))) : '400';
}

/**
 * Font family for a weight. Custom fonts ship one family per weight, so callers should
 * drop fontWeight when they use this (otherwise Android adds fake bold on top).
 */
export function fontFamily(weight: TextStyle['fontWeight'], kind: FontKind = 'sans', italic = false): string {
  const key = weightKey(weight);
  if (kind === 'display') return DISPLAY[key];
  if (italic && key === '400') return 'DMSans_400Regular_Italic';
  return SANS[key];
}

/** Style helper for places that are not plain Text, e.g. TextInput. */
export const font = (weight: TextStyle['fontWeight'] = '400', kind: FontKind = 'sans'): TextStyle => ({
  fontFamily: fontFamily(weight, kind),
});

/** The PWA's monospace (Tag IDs, coordinates). 'monospace' only exists on Android. */
export const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
