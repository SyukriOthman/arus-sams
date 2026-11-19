import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '@/theme/colors';

export type BadgeVariant = 'neutral' | 'active' | 'success' | 'warning' | 'danger' | 'brand';

// Port of PWA components/ui/Badge.jsx. The PWA used a "success" variant that its
// Badge did not define (it rendered unstyled); here "success" maps to the green style.
export default function Badge({
  label,
  variant = 'neutral',
  icon,
}: {
  label: string;
  variant?: BadgeVariant;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const v = VARIANTS[variant];
  return (
    <View style={[styles.badge, { backgroundColor: v.bg, borderColor: v.border }]}>
      {icon ? <Ionicons name={icon} size={12} color={v.text} /> : null}
      <Text style={[styles.text, { color: v.text }]} numberOfLines={1}>
        {label.toUpperCase()}
      </Text>
    </View>
  );
}

const VARIANTS: Record<BadgeVariant, { bg: string; text: string; border: string }> = {
  neutral: { bg: colors.slate100, text: colors.slate600, border: colors.slate200 },
  active: { bg: colors.green50, text: colors.green700, border: colors.green200 },
  success: { bg: colors.green50, text: colors.green700, border: colors.green200 },
  warning: { bg: colors.amber50, text: colors.amber700, border: colors.amber200 },
  danger: { bg: colors.red50, text: colors.red700, border: colors.red200 },
  brand: { bg: colors.teal50, text: colors.teal700, border: colors.teal200 },
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  text: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
});
