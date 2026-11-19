import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '@/theme/colors';

type Variant = 'primary' | 'secondary' | 'danger' | 'outline';

type Props = {
  title?: string;
  children?: ReactNode;
  onPress?: () => void;
  variant?: Variant;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

// Port of PWA components/ui/Button.jsx (primary / secondary / danger variants).
export default function Button({
  title,
  children,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  compact,
  style,
  accessibilityLabel,
}: Props) {
  const v = VARIANTS[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        { backgroundColor: pressed ? v.pressedBg : v.bg, borderColor: v.border },
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={v.text} />
        ) : icon ? (
          <Ionicons name={icon} size={compact ? 16 : 18} color={v.text} />
        ) : null}
        {title ? <Text style={[styles.text, compact && styles.textCompact, { color: v.text }]}>{title}</Text> : null}
        {children}
      </View>
    </Pressable>
  );
}

const VARIANTS: Record<Variant, { bg: string; pressedBg: string; text: string; border: string }> = {
  primary: { bg: colors.teal600, pressedBg: colors.teal700, text: colors.white, border: colors.teal600 },
  secondary: { bg: colors.slate100, pressedBg: colors.slate200, text: colors.slate800, border: colors.slate200 },
  danger: { bg: colors.red50, pressedBg: colors.red100, text: colors.red600, border: colors.red200 },
  outline: { bg: colors.white, pressedBg: colors.slate50, text: colors.slate700, border: colors.slate300 },
};

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { fontSize: 15, fontWeight: '700' },
  textCompact: { fontSize: 13 },
  disabled: { opacity: 0.5 },
});
