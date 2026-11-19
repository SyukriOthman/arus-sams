import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Card from '@/components/ui/Card';
import Badge, { type BadgeVariant } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import ErrorBox from '@/components/ui/ErrorBox';
import { LoadingText } from '@/components/ui/Screen';
import type { WaterStatus } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { formatTime } from '@/lib/format';
import { fetchSchoolTelemetry, requestForceSync, type StationReading } from './api';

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

// Port of PWA features/telemetry/SchoolFloodDashboard.jsx ("Early Warning Telemetry").
export default function FloodDashboard({
  schoolId,
  canForceSync,
  refreshKey,
}: {
  schoolId: string;
  canForceSync: boolean;
  refreshKey?: number;
}) {
  const [telemetry, setTelemetry] = useState<StationReading[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTelemetry(await fetchSchoolTelemetry(schoolId));
    } catch (e) {
      setMessage('Could not load telemetry: ' + (e as Error).message);
    }
  }, [schoolId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load, refreshKey]);

  const handleForceSync = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      const result = await requestForceSync(schoolId);
      if (result === 'timeout') {
        setMessage('The telemetry worker did not respond within 20 seconds. Showing the latest stored readings.');
      }
      await load();
    } catch (e) {
      setMessage('Manual sync failed: ' + (e as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !syncing) return <LoadingText text="Loading live iHYDRO telemetry..." />;

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="cellular-outline" size={22} color={colors.teal600} />
          <Text style={styles.title}>Early Warning Telemetry</Text>
        </View>
        {canForceSync ? (
          <Button
            title={syncing ? 'Syncing...' : 'Force Sync'}
            icon="refresh-outline"
            variant="secondary"
            compact
            loading={syncing}
            onPress={handleForceSync}
          />
        ) : null}
      </View>

      {message ? <ErrorBox message={message} /> : null}

      {telemetry.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No telemetry stations are currently mapped to this school.</Text>
          <Text style={styles.emptyText}>Update the school's coordinates on the web dashboard to assign stations.</Text>
        </Card>
      ) : (
        telemetry.map((node) => {
          const s = STATUS_STYLE[node.status] ?? STATUS_STYLE.unknown;
          return (
            <View key={node.stationId} style={[styles.stationCard, { backgroundColor: s.bg, borderColor: s.border, borderTopColor: s.border }]}>
              <View style={styles.priority}>
                <Badge label={`#${node.priority}`} variant="brand" />
              </View>
              <View style={styles.stationHead}>
                <Text style={styles.stationName}>{node.stationName}</Text>
                <Ionicons name={s.icon} size={24} color={s.text} />
              </View>
              <View style={styles.levelRow}>
                <View>
                  <Text style={styles.levelLabel}>CURRENT LEVEL</Text>
                  <Text style={[styles.level, { color: s.text }]}>
                    {node.currentLevel != null ? node.currentLevel : 'N/A'} <Text style={styles.levelUnit}>m</Text>
                  </Text>
                </View>
                <Text style={styles.danger}>DANGER: {node.dangerLevel ?? '—'}m</Text>
              </View>
              <View style={styles.footer}>
                <Badge label={node.status} variant={s.variant} icon={s.icon} />
                <Text style={styles.updated}>UPDATED: {formatTime(node.recordedAt)}</Text>
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  title: { fontSize: 18, fontWeight: '800', color: colors.slate800, flexShrink: 1 },
  emptyCard: { padding: 24, backgroundColor: colors.slate50, borderStyle: 'dashed', alignItems: 'center' },
  emptyTitle: { fontWeight: '700', color: colors.slate600, textAlign: 'center', marginBottom: 4 },
  emptyText: { fontSize: 13, color: colors.slate500, textAlign: 'center' },
  stationCard: { borderWidth: 1, borderTopWidth: 4, borderRadius: radius.lg, padding: 18, paddingTop: 22, marginTop: 8 },
  priority: { position: 'absolute', top: -12, left: -6 },
  stationHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  stationName: { fontSize: 17, fontWeight: '700', color: colors.slate900, flex: 1 },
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
