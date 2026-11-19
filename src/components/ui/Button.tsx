import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Text from '@/components/ui/AppText';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { brandGradient, brandGradientPressed, colors, radius } from '@/theme/colors';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';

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

// Port of PWA components/ui/Button.jsx (Sarawak_Refactoring): primary is a teal-to-emerald
// gradient, secondary is white with a slate-300 border, plus danger and ghost.
// "outline" is kept as another name for secondary (same look in the new PWA theme).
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
  const v = VARIANTS[variant] ?? VARIANTS.primary;
  const isGradient = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        isGradient ? styles.gradientShadow : { backgroundColor: pressed ? v.pressedBg : v.bg, borderColor: v.border },
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {({ pressed }) => (
        <>
          {isGradient ? (
            <LinearGradient
              colors={pressed ? brandGradientPressed : brandGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <View style={styles.row}>
            {loading ? (
              <ActivityIndicator size="small" color={v.text} />
            ) : icon ? (
              <Ionicons name={icon} size={compact ? 16 : 18} color={v.text} />
            ) : null}
            {title ? <Text style={[styles.text, compact && styles.textCompact, { color: v.text }]}>{title}</Text> : null}
            {children}
          </View>
        </>
      )}
    </Pressable>
  );
}

const SECONDARY = { bg: colors.white, pressedBg: colors.slate50, text: colors.slate700, border: colors.slate300 };

const VARIANTS: Record<Variant, { bg: string; pressedBg: string; text: string; border: string }> = {
  primary: { bg: colors.teal600, pressedBg: colors.teal700, text: colors.white, border: 'transparent' },
  secondary: SECONDARY,
  outline: SECONDARY,
  danger: { bg: colors.red50, pressedBg: colors.red100, text: colors.red700, border: colors.red200 },
  ghost: { bg: 'transparent', pressedBg: colors.slate100, text: colors.slate600, border: 'transparent' },
};

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gradientShadow: {
    borderColor: 'transparent',
    shadowColor: colors.teal600,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  compact: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { fontSize: 15, fontWeight: '600' },
  textCompact: { fontSize: 13 },
  disabled: { opacity: 0.5 },
});
