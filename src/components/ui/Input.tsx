import { useState } from 'react';
import { StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, radius } from '@/theme/colors';

type Props = TextInputProps & {
  label?: string;
  containerStyle?: StyleProp<ViewStyle>;
  invalid?: boolean;
  valid?: boolean;
};

// Port of PWA components/ui/Input.jsx and Textarea.jsx (pass `multiline` for a textarea).
export default function Input({
  label,
  containerStyle,
  style,
  invalid,
  valid,
  multiline,
  onFocus,
  onBlur,
  ...props
}: Props) {
  const [focused, setFocused] = useState(false);
  const borderColor = invalid ? colors.red400 : valid ? colors.green400 : focused ? colors.teal500 : colors.slate300;
  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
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
          { borderColor, backgroundColor: focused ? colors.white : colors.slate50 },
          style,
        ]}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  label: { fontSize: 13, fontWeight: '700', color: colors.slate700, marginBottom: 6 },
  input: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderRadius: radius.md,
    fontSize: 15,
    color: colors.slate900,
  },
  multiline: { minHeight: 72 },
});
