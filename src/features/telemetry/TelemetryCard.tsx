import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Badge, { type BadgeVariant } from '@/components/ui/Badge';
import type { WaterStatus } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { formatTime } from '@/lib/format';
import type { StationReading } from './api';

const STATUS_STYLE: Record<
  WaterStatus,
  { bg: string; text: string; border: string; variant: BadgeVariant; icon: keyof typeof Ionicons.glyphMap }
> = {
  normal: { bg: colors.emerald50, text: colors.emerald800, border: colors.emerald200, variant: 'active', icon: 'checkmark-circle-outline' },
  alert: { bg: colors.yellow50, text: colors.yellow800, border: colors.yellow200, variant: 'warning', icon: 'warning-outline' },
  warning: { bg: colors.orange50, text: colors.orange800, border: colors.orange200, variant: 'warning', icon: 'warning-outline' },
  danger: { bg: colors.red50, text: colors.red800, border: colors.red300, variant: 'danger', icon: 'shield-outline' },
  unknown: { bg: colors.slate50, text: colors.slate600, border: colors.slate200, variant: 'neutral', icon: 'alert-circle-outline' },
};

// Port of PWA features/telemetry/TelemetryCard.jsx (Sarawak_Refactoring): one station card.
export default function TelemetryCard({ node }: { node: StationReading }) {
  const s = STATUS_STYLE[node.status] ?? STATUS_STYLE.unknown;
  return (
    <View style={[styles.card, { backgroundColor: s.bg, borderColor: s.border, borderTopColor: s.border }]}>
      <View style={styles.priority}>
        <Badge label={`#${node.priority}`} variant="brand" />
      </View>
      <View style={styles.head}>
        <Text style={styles.name} font="sans">
          {node.stationName}
        </Text>
        <Ionicons name={s.icon} size={24} color={s.text} />
      </View>
      <View style={styles.levelRow}>
        <View>
          <Text style={styles.levelLabel}>CURRENT LEVEL</Text>
          <Text style={[styles.level, { color: s.text }]} font="sans">
            {node.currentLevel != null ? node.currentLevel : 'N/A'} <Text style={styles.levelUnit}>m</Text>
          </Text>
        </View>
        <Text style={styles.danger}>DANGER: {node.dangerLevel ?? '—'}m</Text>
      </View>
      <View style={styles.footer}>
        <Badge label={node.status} variant={s.variant} icon={s.icon} />
        <Text style={styles.updated}>UPDATED: {node.recordedAt ? formatTime(node.recordedAt) : 'NEVER'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderTopWidth: 4, borderRadius: radius.xl, padding: 18, paddingTop: 22, marginTop: 10 },
  priority: { position: 'absolute', top: -12, left: -6 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  name: { fontSize: 18, fontWeight: '700', color: colors.slate900, flex: 1 },
  levelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 18 },
  levelLabel: { fontSize: 10, fontWeight: '700', color: colors.slate500, letterSpacing: 1.5, marginBottom: 2 },
  level: { fontSize: 36, fontWeight: '900' },
  levelUnit: { fontSize: 18, fontWeight: '700', opacity: 0.6 },
  danger: { fontSize: 12, fontWeight: '700', color: colors.slate400 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.05)',
  },
  updated: { fontSize: 10, fontWeight: '700', color: colors.slate500 },
});
