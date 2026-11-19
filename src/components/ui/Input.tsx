import { ReactNode, useState } from 'react';
import { StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '@/theme/colors';
import { font } from '@/theme/typography';

type Props = TextInputProps & {
  label?: string;
  containerStyle?: StyleProp<ViewStyle>;
  invalid?: boolean;
  valid?: boolean;
  /** Icon inside the field on the left (PWA Input `icon`). */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Element inside the field on the right, e.g. a show/hide password button (PWA `rightElement`). */
  rightElement?: ReactNode;
};

// Port of PWA components/ui/Input.jsx and Textarea.jsx (Sarawak_Refactoring): uppercase
// label, white field, rounded-xl, optional left icon and right element.
// Pass `multiline` for a textarea.
export default function Input({
  label,
  containerStyle,
  style,
  invalid,
  valid,
  multiline,
  icon,
  rightElement,
  onFocus,
  onBlur,
  ...props
}: Props) {
  const [focused, setFocused] = useState(false);
  const borderColor = invalid ? colors.red400 : valid ? colors.green400 : focused ? colors.teal600 : colors.slate300;
  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? <Text style={styles.label}>{label.toUpperCase()}</Text> : null}
      <View>
        {icon ? (
          <View style={styles.icon} pointerEvents="none">
            <Ionicons name={icon} size={20} color={colors.slate400} />
          </View>
        ) : null}
        <TextInput
          placeholderTextColor={colors.slate400}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            multiline && styles.multiline,
            icon ? { paddingLeft: 44 } : null,
            rightElement ? { paddingRight: 48 } : null,
            { borderColor },
            focused && styles.focusRing,
            style,
          ]}
          {...props}
        />
        {rightElement ? <View style={styles.right}>{rightElement}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  label: { fontSize: 12, fontWeight: '700', color: colors.slate600, letterSpacing: 0.8, marginBottom: 6 },
  input: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    fontSize: 15,
    color: colors.slate900,
    ...font('400'),
  },
  focusRing: {
    shadowColor: colors.teal500,
    shadowOpacity: 0.3,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 0 },
  },
  multiline: { minHeight: 72 },
  icon: { position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center', zIndex: 1 },
  right: { position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center' },
});
