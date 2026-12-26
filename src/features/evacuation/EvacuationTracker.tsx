import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import PulsingView from '@/components/ui/PulsingView';
import { LoadingText } from '@/components/ui/Screen';
import { canCommandEvacuation } from '@/features/auth/roles';
import type { EvacuationLocation, EvacuationOrder, EvacuationStatus, Role } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { MONO } from '@/theme/typography';
import {
  endEvacuation,
  fetchEvacuationBoard,
  getLocationHierarchy,
  onEvacuationGenerated,
  setOrderStatus,
  subscribeEvacuationOrders,
  type ProtectInPlaceAsset,
} from './api';
import { askProtectInPlace } from './askProtectInPlace';
import { confirmFloodMove } from './protectInPlace';
import ProtectInPlaceList from './ProtectInPlaceList';

// Port of PWA features/telemetry/EvacuationTracker.jsx (Sarawak_Refactoring):
// "Live Evacuation Task Board" with live multi-teacher sync, claim ("Moving Now") / release /
// "Mark Evacuated", room filter, hide-evacuated toggle, progress bar and the Headmaster /
// Asset Teacher stand-down. The PWA table rows become one card per asset on the phone.
export default function EvacuationTracker({
  schoolId,
  role,
  staffName,
  showWhenEmpty = false,
}: {
  schoolId: string;
  role: Role | null;
  staffName?: string | null;
  /** The PWA hides the board when there are no orders; the stand-alone screen shows a note instead. */
  showWhenEmpty?: boolean;
}) {
  const [orders, setOrders] = useState<EvacuationOrder[]>([]);
  const [locationMap, setLocationMap] = useState<Record<number, EvacuationLocation>>({});
  const [protectInPlace, setProtectInPlace] = useState<ProtectInPlaceAsset[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedRoom, setSelectedRoom] = useState('ALL');
  const [hideEvacuated, setHideEvacuated] = useState(false);
  const [confirmStandDown, setConfirmStandDown] = useState(false);
  const [isStandingDown, setIsStandingDown] = useState(false);

  const canCommand = canCommandEvacuation(role);
  const displayName = staffName?.trim() || 'Staff Member';

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setActionError(null);
    try {
      const board = await fetchEvacuationBoard(schoolId);
      setOrders(board.orders);
      setLocationMap(board.locationMap);
      setProtectInPlace(board.protectInPlace);
    } catch {
      setActionError('Failed to load live evacuation orders. Please refresh.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  // Initial load + Realtime subscription for live multi-teacher sync.
  useEffect(() => {
    fetchOrders();
    const offLocal = onEvacuationGenerated(fetchOrders);
    const offRealtime = subscribeEvacuationOrders(schoolId, 'tracker-orders', fetchOrders);
    return () => {
      offLocal();
      offRealtime();
    };
  }, [schoolId, fetchOrders]);

  const handleStatusChange = async (order: EvacuationOrder, nextStatus: EvacuationStatus) => {
    const orderId = order.order_id;
    // FIX vs PWA: warn if the asset was marked Protect in Place after the list was made. Asked once, when the task starts.
    if (order.status === 'pending' && order.assets) {
      const { asset_name, is_movable, immovable_reason } = order.assets;
      const asset = { asset_name: asset_name || 'This asset', is_movable, immovable_reason };
      if (!(await confirmFloodMove(asset, askProtectInPlace))) return;
    }
    setUpdatingId(orderId);
    setActionError(null);
    const assignedName = nextStatus === 'pending' ? null : displayName;
    try {
      await setOrderStatus(orderId, nextStatus, assignedName);
      // Optimistic local update for instant button feedback.
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? { ...o, status: nextStatus, handled_by_name: assignedName } : o)));
    } catch (e) {
      setActionError(`Could not update task: ${(e as Error).message}. Ensure your account has Supabase UPDATE permissions.`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleEndEvacuation = async () => {
    setIsStandingDown(true);
    setActionError(null);
    try {
      await endEvacuation(schoolId, displayName);
      setConfirmStandDown(false);
      await fetchOrders();
    } catch (e) {
      setActionError(`Failed to stand down evacuation: ${(e as Error).message}`);
    } finally {
      setIsStandingDown(false);
    }
  };

  const originRooms = useMemo(() => {
    const counts: Record<string, number> = {};
    orders.forEach((o) => {
      const room = o.from_location?.location_name || 'Unassigned Location';
      counts[room] = (counts[room] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0]));
  }, [orders]);

  const filtered = useMemo(
    () =>
      orders.filter((o) => {
        const room = o.from_location?.location_name || 'Unassigned Location';
        if (selectedRoom !== 'ALL' && room !== selectedRoom) return false;
        if (hideEvacuated && o.status === 'evacuated') return false;
        return true;
      }),
    [orders, selectedRoom, hideEvacuated],
  );

  if (loading && orders.length === 0 && !protectInPlace?.length) return <LoadingText text="Loading live evacuation task list..." />;

  if (orders.length === 0) {
    const protectList = <ProtectInPlaceList assets={protectInPlace} locationMap={locationMap} />;
    if (!showWhenEmpty) return protectList;
    return (
      <View style={{ gap: 14 }}>
        <Card style={styles.emptyCard}>
          <Ionicons name="shield-checkmark-outline" size={28} color={colors.emerald600} />
          <Text style={styles.emptyTitle}>No active evacuation</Text>
          <Text style={styles.emptyText}>Evacuation tasks appear here when the Headmaster or Asset Teacher confirms an evacuation.</Text>
          {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
        </Card>
        {protectList}
      </View>
    );
  }

  const active = orders.filter((o) => o.status !== 'cancelled');
  const evacuatedCount = active.filter((o) => o.status === 'evacuated').length;
  const inProgressCount = active.filter((o) => o.status === 'in_progress').length;
  const remaining = active.filter((o) => o.status === 'pending' || o.status === 'in_progress').length;
  const progress = active.length > 0 ? Math.round((evacuatedCount / active.length) * 100) : 100;

  return (
    <View style={{ gap: 14 }}>
      {/* Header + stand-down controls */}
      <View style={{ gap: 10 }}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Live Evacuation Task Board</Text>
          {remaining > 0 ? (
            <View style={styles.emergencyPill}>
              <PulsingView min={0.2}>
                <View style={styles.emergencyDot} />
              </PulsingView>
              <Text style={styles.emergencyText}>ACTIVE EMERGENCY</Text>
            </View>
          ) : (
            <Badge label="All Clear" variant="success" icon="shield-checkmark-outline" />
          )}
        </View>
        <Text style={styles.subtitle}>Claim assets as you move them so staff can coordinate across rooms in real time.</Text>
        {remaining > 0 ? (
          <Button title="Scan Assets Into Safe Room" icon="qr-code-outline" onPress={() => router.push('/move')} />
        ) : null}
        <View style={styles.headerButtons}>
          {canCommand && remaining > 0 && !confirmStandDown ? (
            <Button title="End Evacuation" icon="warning-outline" variant="danger" compact onPress={() => setConfirmStandDown(true)} />
          ) : null}
          <Button
            title={loading ? 'Syncing...' : 'Sync Now'}
            icon="refresh-outline"
            variant="secondary"
            compact
            loading={loading}
            onPress={fetchOrders}
          />
        </View>
      </View>

      {confirmStandDown ? (
        <View style={styles.confirmBox}>
          <Text style={styles.confirmText}>
            <Text style={{ fontWeight: '700' }}>Confirm Emergency Stand-Down?</Text> This will cancel the remaining{' '}
            <Text style={{ fontWeight: '700' }}>{remaining}</Text> unmoved tasks and clear the live emergency alert for all staff.
            Evacuated logs will be preserved.
          </Text>
          <View style={styles.headerButtons}>
            <Button
              title={isStandingDown ? 'Closing...' : 'Confirm Stand Down'}
              variant="danger"
              compact
              loading={isStandingDown}
              onPress={handleEndEvacuation}
            />
            <Button title="Cancel" variant="secondary" compact disabled={isStandingDown} onPress={() => setConfirmStandDown(false)} />
          </View>
        </View>
      ) : null}

      {actionError ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnText}>{actionError}</Text>
        </View>
      ) : null}

      <Card style={styles.boardCard}>
        {/* Summary + filters */}
        <View style={styles.summary}>
          <View style={styles.progressHead}>
            <Text style={styles.progressTitle}>
              {evacuatedCount} of {active.length} Assets Evacuated ({progress}%)
            </Text>
            <Text style={styles.progressSub}>
              {inProgressCount} in transit · {remaining - inProgressCount} waiting
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress}%`, backgroundColor: progress === 100 ? colors.emerald500 : colors.teal600 }]} />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <RoomChip label={`All Origin Rooms (${orders.length})`} active={selectedRoom === 'ALL'} onPress={() => setSelectedRoom('ALL')} />
            {originRooms.map(([room, count]) => (
              <RoomChip key={room} label={`${room} (${count})`} active={selectedRoom === room} onPress={() => setSelectedRoom(room)} />
            ))}
          </ScrollView>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Hide Evacuated</Text>
            <Switch
              value={hideEvacuated}
              onValueChange={setHideEvacuated}
              trackColor={{ true: colors.teal600, false: colors.slate300 }}
              thumbColor={colors.white}
              accessibilityLabel="Hide evacuated assets"
            />
          </View>
        </View>

        {filtered.length === 0 ? (
          <Text style={styles.noMatch}>No evacuation tasks match the current room or status filter.</Text>
        ) : (
          filtered.map((order) => (
            <OrderRow
              key={order.order_id}
              order={order}
              locationMap={locationMap}
              updating={updatingId === order.order_id}
              onChange={handleStatusChange}
            />
          ))
        )}
      </Card>

      <ProtectInPlaceList assets={protectInPlace} locationMap={locationMap} />
    </View>
  );
}

function RoomChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]} accessibilityRole="button" accessibilityState={{ selected: active }}>
      <Ionicons name="funnel-outline" size={13} color={active ? colors.white : colors.slate400} />
      <Text style={[styles.chipText, active && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

function OrderRow({
  order,
  locationMap,
  updating,
  onChange,
}: {
  order: EvacuationOrder;
  locationMap: Record<number, EvacuationLocation>;
  updating: boolean;
  onChange: (order: EvacuationOrder, next: EvacuationStatus) => void;
}) {
  const isEvacuated = order.status === 'evacuated';
  const isInProgress = order.status === 'in_progress';
  const isCancelled = order.status === 'cancelled';
  const done = isEvacuated || isCancelled;
  const origin = getLocationHierarchy(order.from_location, locationMap);
  const destination = order.target_location
    ? getLocationHierarchy(order.target_location, locationMap)
    : { roomName: 'Designated Safe Zone', parentPath: null };

  return (
    <View style={[styles.row, done ? styles.rowDone : isInProgress ? styles.rowInProgress : null]}>
      <View style={styles.rowTop}>
        <View style={[styles.rank, done ? styles.rankDone : order.priority_rank <= 3 ? styles.rankHigh : styles.rankNormal]}>
          <Text style={[styles.rankText, done ? { color: colors.slate500 } : order.priority_rank <= 3 ? { color: colors.red700 } : null]}>
            #{order.priority_rank}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.assetName}>{order.assets?.asset_name || 'Unknown Asset'}</Text>
          <View style={styles.assetMeta}>
            <Text style={styles.assetId}>{order.asset_id}</Text>
            {(order.assets?.criticality_level ?? 0) >= 4 && !isEvacuated ? <Text style={styles.critical}>High Criticality</Text> : null}
          </View>
          <Text style={styles.score}>
            Score {order.mcda_score != null ? Number(order.mcda_score).toFixed(4) : '—'} · Criticality {order.assets?.criticality_level ?? 3}/5
            {order.assets?.acquisition_price != null ? ` · RM ${Number(order.assets.acquisition_price).toLocaleString()}` : ''}
          </Text>
        </View>
      </View>

      {/* From → To route */}
      <View style={styles.route}>
        <View style={[styles.place, styles.placeFrom]}>
          {origin.parentPath ? <Text style={styles.placePathFrom}>{origin.parentPath}</Text> : null}
          <View style={styles.placeNameRow}>
            <Ionicons name="location-outline" size={14} color={colors.red500} />
            <Text style={styles.placeName}>{origin.roomName}</Text>
          </View>
        </View>
        <Ionicons name="arrow-down" size={16} color={colors.slate400} style={{ alignSelf: 'center' }} />
        <View style={[styles.place, styles.placeTo]}>
          {destination.parentPath ? <Text style={styles.placePathTo}>{destination.parentPath}</Text> : null}
          <View style={styles.placeNameRow}>
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.emerald600} />
            <Text style={[styles.placeName, { color: colors.emerald900 }]}>{destination.roomName}</Text>
          </View>
        </View>
      </View>

      {/* Status + handler */}
      <View style={{ gap: 4 }}>
        {isEvacuated ? (
          <>
            <Badge label="Evacuated" variant="success" icon="checkmark-circle-outline" />
            {order.handled_by_name ? (
              <Text style={styles.handler}>
                By <Text style={{ fontWeight: '500', color: colors.slate700 }}>{order.handled_by_name}</Text>
              </Text>
            ) : null}
          </>
        ) : isInProgress ? (
          <>
            <Badge label="In Progress" variant="brand" icon="hand-left-outline" />
            {order.handled_by_name ? (
              <Text style={[styles.handler, { color: colors.amber800 }]}>
                Claimed by <Text style={{ fontWeight: '600' }}>{order.handled_by_name}</Text>
              </Text>
            ) : null}
          </>
        ) : isCancelled ? (
          <>
            <Badge label="Stood Down" variant="warning" />
            {order.handled_by_name ? <Text style={styles.handler}>{order.handled_by_name}</Text> : null}
          </>
        ) : (
          <Badge label="Pending Rescue" variant="warning" icon="time-outline" />
        )}
      </View>

      {/* Actions */}
      {!done ? (
        <View style={styles.actions}>
          {!isInProgress ? (
            <Button
              title="Moving Now"
              icon="hand-left-outline"
              variant="secondary"
              compact
              disabled={updating}
              onPress={() => onChange(order, 'in_progress')}
              style={{ flex: 1 }}
            />
          ) : (
            <Pressable onPress={() => onChange(order, 'pending')} disabled={updating} style={styles.release} hitSlop={6}>
              <Text style={styles.releaseText}>Release</Text>
            </Pressable>
          )}
          <Button
            title={updating ? 'Saving...' : 'Mark Evacuated'}
            icon="checkmark-circle-outline"
            compact
            disabled={updating}
            onPress={() => onChange(order, 'evacuated')}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  score: { fontSize: 12, color: colors.slate500, marginTop: 4 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  title: { fontSize: 20, fontWeight: '700', color: colors.slate800 },
  subtitle: { fontSize: 14, color: colors.slate500 },
  emergencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.red100,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  emergencyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.red600 },
  emergencyText: { fontSize: 11, fontWeight: '700', color: colors.red700, letterSpacing: 0.6 },
  headerButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  confirmBox: { padding: 14, backgroundColor: colors.red50, borderWidth: 1, borderColor: colors.red200, borderRadius: radius.md, gap: 12 },
  confirmText: { fontSize: 14, color: colors.red900, lineHeight: 20 },
  warnBox: { padding: 12, backgroundColor: colors.amber50, borderWidth: 1, borderColor: colors.amber300, borderRadius: radius.md },
  warnText: { fontSize: 14, color: colors.amber900 },
  boardCard: { borderTopWidth: 4, borderTopColor: colors.red600 },
  summary: { padding: 14, backgroundColor: colors.slate50, borderBottomWidth: 1, borderBottomColor: colors.slate200, gap: 10 },
  progressHead: { gap: 2 },
  progressTitle: { fontSize: 14, fontWeight: '700', color: colors.slate800 },
  progressSub: { fontSize: 12, fontWeight: '500', color: colors.slate500 },
  progressTrack: { height: 10, borderRadius: 5, backgroundColor: colors.slate200, overflow: 'hidden' },
  progressFill: { height: '100%' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.slate300,
    backgroundColor: colors.white,
    minHeight: 36,
  },
  chipActive: { backgroundColor: colors.teal600, borderColor: colors.teal600 },
  chipText: { fontSize: 12, fontWeight: '500', color: colors.slate700 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { fontSize: 13, fontWeight: '500', color: colors.slate700 },
  noMatch: { padding: 28, textAlign: 'center', fontSize: 14, color: colors.slate500 },
  row: { padding: 14, gap: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  rowDone: { backgroundColor: 'rgba(248,250,252,0.7)', opacity: 0.75 },
  rowInProgress: { backgroundColor: 'rgba(255,251,235,0.4)' },
  rowTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  rank: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  rankDone: { backgroundColor: colors.slate200, borderColor: colors.slate200 },
  rankHigh: { backgroundColor: colors.red100, borderColor: colors.red200 },
  rankNormal: { backgroundColor: colors.slate100, borderColor: colors.slate200 },
  rankText: { fontFamily: MONO, fontSize: 13, fontWeight: '700', color: colors.slate700 },
  assetName: { fontSize: 15, fontWeight: '700', color: colors.slate900 },
  assetMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 },
  assetId: {
    fontFamily: MONO,
    fontSize: 11,
    color: colors.slate600,
    backgroundColor: colors.slate100,
    borderWidth: 1,
    borderColor: colors.slate200,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  critical: { fontSize: 11, fontWeight: '600', color: colors.red600 },
  route: { gap: 6 },
  place: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  placeFrom: { backgroundColor: 'rgba(254,242,242,0.7)', borderColor: 'rgba(254,202,202,0.8)' },
  placeTo: { backgroundColor: 'rgba(236,253,245,0.7)', borderColor: 'rgba(167,243,208,0.8)' },
  placePathFrom: { fontSize: 11, fontWeight: '500', color: 'rgba(220,38,38,0.8)' },
  placePathTo: { fontSize: 11, fontWeight: '500', color: 'rgba(4,120,87,0.8)' },
  placeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  placeName: { fontSize: 13, fontWeight: '700', color: colors.slate800, flexShrink: 1 },
  handler: { fontSize: 12, color: colors.slate500 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  release: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  releaseText: { fontSize: 13, color: colors.slate500, textDecorationLine: 'underline' },
  emptyCard: { padding: 24, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.slate800 },
  emptyText: { fontSize: 13, color: colors.slate500, textAlign: 'center' },
  errorText: { fontSize: 13, color: colors.red700, textAlign: 'center' },
});
