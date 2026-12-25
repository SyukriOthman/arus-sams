import { StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import Card from '@/components/ui/Card';
import type { Asset } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { isAuditRequested, isDisposalOpen, isDisposed, isInRepair, isLost, isOperational } from './status';

// Port of PWA features/assets/AssetAnalytics.jsx (Sarawak-Refactoring): seven metric tiles
// (Total, Operational, Audit Req, Disposal Req, In Repair, Disposed, Lost) + health distribution bar.
export default function AssetAnalytics({ assets, title = 'Asset Intelligence' }: { assets: Asset[]; title?: string }) {
  if (!assets.length) {
    return (
      <Card style={{ padding: 24 }}>
        <Text style={styles.empty}>No asset data available yet.</Text>
      </Card>
    );
  }

  const total = assets.length;
  const active = assets.filter((a) => isOperational(a.status)).length;
  const auditReq = assets.filter((a) => isAuditRequested(a.status)).length;
  const disposalReq = assets.filter((a) => isDisposalOpen(a.status)).length;
  const maintenance = assets.filter((a) => isInRepair(a.status)).length;
  const disposed = assets.filter((a) => isDisposed(a.status)).length;
  const lost = assets.filter((a) => isLost(a.status)).length;

  const tiles = [
    { label: 'Total', value: total, icon: null, bg: colors.slate50, border: colors.slate200, fg: colors.slate500, num: colors.slate800 },
    { label: 'Operational', value: active, icon: 'checkmark-circle-outline' as const, bg: colors.green50, border: colors.green200, fg: colors.green700, num: colors.green800 },
    { label: 'Audit Req', value: auditReq, icon: 'clipboard-outline' as const, bg: colors.indigo50, border: colors.indigo200, fg: colors.indigo700, num: colors.indigo800 },
    { label: 'Disposal Req', value: disposalReq, icon: 'trash-outline' as const, bg: colors.purple50, border: colors.purple200, fg: colors.purple700, num: colors.purple800 },
    { label: 'In Repair', value: maintenance, icon: 'construct-outline' as const, bg: colors.amber50, border: colors.amber200, fg: colors.amber700, num: colors.amber800 },
    { label: 'Disposed', value: disposed, icon: 'archive-outline' as const, bg: colors.red50, border: colors.red200, fg: colors.red700, num: colors.red800 },
    { label: 'Lost', value: lost, icon: 'search-circle-outline' as const, bg: colors.rose50, border: colors.rose200, fg: colors.rose700, num: colors.rose800 },
  ];

  const pct = (n: number) => `${(n / total) * 100}%` as const;

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Ionicons name="bar-chart-outline" size={22} color={colors.blue600} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>Real-time status overview of regional equipment</Text>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.grid}>
          {tiles.map((t) => (
            <View key={t.label} style={[styles.tile, { backgroundColor: t.bg, borderColor: t.border }]}>
              <View style={styles.tileLabelRow}>
                {t.icon ? <Ionicons name={t.icon} size={14} color={t.fg} /> : null}
                <Text style={[styles.tileLabel, { color: t.fg }]} numberOfLines={1}>
                  {t.label.toUpperCase()}
                </Text>
              </View>
              <Text style={[styles.tileNum, { color: t.num }]} font="sans">
                {t.value}
              </Text>
            </View>
          ))}
        </View>

        <Text style={[styles.tileLabel, { marginTop: 4 }]}>INVENTORY HEALTH DISTRIBUTION</Text>
        <View
          style={styles.bar}
          accessibilityLabel={`Operational ${active}, audit requested ${auditReq}, disposal requested or approved ${disposalReq}, in repair ${maintenance}, disposed ${disposed}, lost ${lost}`}
        >
          <View style={{ width: pct(active), backgroundColor: colors.green500 }} />
          <View style={{ width: pct(auditReq), backgroundColor: colors.indigo400 }} />
          <View style={{ width: pct(disposalReq), backgroundColor: colors.purple500 }} />
          <View style={{ width: pct(maintenance), backgroundColor: colors.amber500 }} />
          <View style={{ width: pct(disposed), backgroundColor: colors.red500 }} />
          <View style={{ width: pct(lost), backgroundColor: colors.rose400 }} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.slate500, fontWeight: '500', textAlign: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    backgroundColor: colors.slate50,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate200,
  },
  headerIcon: { padding: 8, backgroundColor: colors.blue100, borderRadius: radius.md },
  title: { fontSize: 18, fontWeight: '700', color: colors.slate800 },
  subtitle: { fontSize: 13, color: colors.slate500 },
  body: { padding: 16, gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: radius.md, padding: 12 },
  tileLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tileLabel: { fontSize: 11, fontWeight: '700', color: colors.slate500, letterSpacing: 0.5 },
  tileNum: { fontSize: 28, fontWeight: '900', marginTop: 2 },
  bar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: colors.slate100,
    borderWidth: 1,
    borderColor: colors.slate200,
  },
});
