import { StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '@/theme/colors';

export default function ErrorBox({ message, title }: { message: string; title?: string }) {
  return (
    <View style={styles.box} accessibilityRole="alert">
      <Ionicons name="warning-outline" size={18} color={colors.red600} />
      <View style={{ flex: 1 }}>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <Text style={styles.text}>{message}</Text>
      </View>
    </View>
  );
}

export function SuccessBox({ message }: { message: string }) {
  return (
    <View style={[styles.box, styles.success]}>
      <Ionicons name="checkmark-circle-outline" size={18} color={colors.green700} />
      <Text style={[styles.text, { color: colors.green800 }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: colors.red50,
    borderColor: colors.red200,
    borderWidth: 1,
    borderRadius: radius.lg,
    alignItems: 'flex-start',
  },
  success: { backgroundColor: colors.green50, borderColor: colors.green200 },
  title: { fontSize: 14, fontWeight: '700', color: colors.red700, marginBottom: 2 },
  text: { fontSize: 13, color: colors.red700, flexShrink: 1 },
});
