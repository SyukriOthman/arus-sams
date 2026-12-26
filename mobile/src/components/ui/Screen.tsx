import { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { colors } from '@/theme/colors';

// Scrollable page body with the PWA's slate-50 background and optional pull-to-refresh.
export function Screen({
  children,
  refreshing,
  onRefresh,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.teal600} colors={[colors.teal600]} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function LoadingText({ text }: { text: string }) {
  return <Text style={styles.loading}>{text}</Text>;
}

export function SectionLabel({ text, required }: { text: string; required?: boolean }) {
  return (
    <Text style={styles.sectionLabel}>
      {text.toUpperCase()}
      {required ? <Text style={{ color: colors.red400 }}> *</Text> : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.slate50 },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 22, fontWeight: '800', color: colors.slate800 },
  subtitle: { fontSize: 14, color: colors.slate500, marginTop: 4 },
  loading: { padding: 24, fontWeight: '700', color: colors.slate500, textAlign: 'center' },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.slate500, letterSpacing: 0.8, marginBottom: 10 },
});
