import { StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '@/theme/colors';

export type BadgeVariant = 'neutral' | 'active' | 'normal' | 'success' | 'alert' | 'warning' | 'danger' | 'brand';

// Port of PWA components/ui/Badge.jsx (Sarawak_Refactoring): rounded-full pill, emerald
// "active"/"normal", amber "alert", orange "warning". The PWA still uses a "success" variant
// it does not define, so it falls back to neutral there; here it keeps the emerald style.
export default function Badge({
  label,
  variant = 'neutral',
  icon,
}: {
  label: string;
  variant?: BadgeVariant;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const v = VARIANTS[variant] ?? VARIANTS.neutral;
  return (
    <View style={[styles.badge, { backgroundColor: v.bg, borderColor: v.border }]}>
      {icon ? <Ionicons name={icon} size={13} color={v.text} /> : null}
      <Text style={[styles.text, { color: v.text }]} numberOfLines={1}>
        {label.toUpperCase()}
      </Text>
    </View>
  );
}

const EMERALD = { bg: colors.emerald50, text: colors.emerald700, border: colors.emerald200 };

const VARIANTS: Record<BadgeVariant, { bg: string; text: string; border: string }> = {
  neutral: { bg: colors.slate100, text: colors.slate700, border: colors.slate200 },
  active: EMERALD,
  normal: EMERALD,
  success: EMERALD,
  alert: { bg: colors.amber50, text: colors.amber800, border: colors.amber200 },
  warning: { bg: colors.orange50, text: colors.orange800, border: colors.orange200 },
  danger: { bg: colors.red50, text: colors.red700, border: colors.red200 },
  brand: { bg: colors.teal50, text: colors.teal700, border: colors.teal200 },
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  text: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
});
