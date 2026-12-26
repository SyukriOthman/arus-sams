import { StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import Card from '@/components/ui/Card';
import { colors, radius } from '@/theme/colors';
import { CONDITION_BADGE, conditionDot } from './constants';
import type { RecentAudit } from './api';
import { MONO } from '@/theme/typography';

// "Today's Audits" list from PWA MobileAudit.jsx.
export default function RecentAudits({ audits }: { audits: RecentAudit[] }) {
  if (!audits.length) return null;
  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>Today's Audits</Text>
        <View style={styles.countPill}>
          <Text style={styles.countText}>{audits.length} completed</Text>
        </View>
      </View>
      {audits.map((a, i) => {
        const badge = CONDITION_BADGE[a.asset_condition] ?? { bg: colors.slate100, text: colors.slate600 };
        return (
          <View key={i} style={[styles.row, i > 0 && styles.rowBorder]}>
            <View style={[styles.dot, { backgroundColor: conditionDot(a.asset_condition) }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>
                {a.assets?.asset_name || '—'}
              </Text>
              {a.assets?.qr_code_id ? <Text style={styles.qr}>{a.assets.qr_code_id}</Text> : null}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                <Text style={[styles.badgeText, { color: badge.text }]}>{a.asset_condition}</Text>
              </View>
              <Text style={styles.time}>{a.inspection_time}</Text>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate100,
  },
  title: { fontSize: 14, fontWeight: '700', color: colors.slate700 },
  countPill: { backgroundColor: colors.teal100, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  countText: { fontSize: 12, fontWeight: '700', color: colors.teal700 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.slate100 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { fontSize: 14, fontWeight: '700', color: colors.slate800 },
  qr: { fontSize: 12, fontFamily: MONO, color: colors.teal500 },
  badge: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  time: { fontSize: 11, color: colors.slate400 },
});
