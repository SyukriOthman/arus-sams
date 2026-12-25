import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Badge from '@/components/ui/Badge';
import Card from '@/components/ui/Card';
import ErrorBox from '@/components/ui/ErrorBox';
import { LoadingText, PageHeader, Screen } from '@/components/ui/Screen';
import { subscribeAssetUpdates } from '@/features/assets/api';
import { subscribeEvacuationOrders } from '@/features/evacuation/api';
import type { MoveActor } from '@/features/move/api';
import { errorText, RoomCard, ScanCard, ScanEntries, useRoomScan } from '@/features/move/RoomScan';
import { colors, radius } from '@/theme/colors';
import { MONO } from '@/theme/typography';
import { fetchReturnOverview, returnAsset, startReturnSession, type ReturnOverview } from './api';
import { listAssetsToReturn, type ReturnListItem, type ReturnSession } from './rules';

/** After a flood: list the assets in a Temporary Location, then scan the Home Room and each asset. */
export default function ReturnAssets({ actor }: { actor: MoveActor }) {
  const { schoolId } = actor;
  const focused = useIsFocused();
  const [overview, setOverview] = useState<ReturnOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await fetchReturnOverview(schoolId));
      setError(null);
    } catch (e) {
      setError('Could not load the assets to return: ' + errorText(e));
    }
  }, [schoolId]);

  useEffect(() => {
    if (focused) load();
  }, [focused, load]);

  // Live updates. Kept while the screen is mounted, so reopening it quickly cannot reuse a closing channel.
  useEffect(() => {
    const offAssets = subscribeAssetUpdates(schoolId, load, 'return-assets');
    const offOrders = subscribeEvacuationOrders(schoolId, 'return-orders', load);
    return () => {
      offAssets();
      offOrders();
    };
  }, [schoolId, load]);

  const scan = useRoomScan<ReturnSession>({
    startSession: (code) => startReturnSession(code, actor),
    scanAsset: (code, session) => returnAsset(code, session, actor),
    onSaved: load,
  });

  const roomId = scan.session?.room.locationId ?? null;
  const items = useMemo(
    () => (overview ? listAssetsToReturn(overview.assets, overview.locationPaths, roomId) : []),
    [overview, roomId],
  );
  const hereCount = items.filter((i) => i.belongsHere).length;

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <PageHeader title="Return Assets" subtitle="Bring the assets back to their Home Room. Scan the room once, then scan each asset." />

      {error ? <ErrorBox message={error} /> : null}
      {!overview && !error ? <LoadingText text="Loading assets to return..." /> : null}

      {overview?.evacuationActive ? (
        <View style={styles.notice} accessibilityRole="alert">
          <Ionicons name="warning-outline" size={18} color={colors.amber800} />
          <Text style={styles.noticeText}>A flood evacuation is still active. You can return assets after it ends.</Text>
        </View>
      ) : null}

      {overview && !overview.evacuationActive && (items.length > 0 || scan.session) ? (
        <>
          <RoomCard scan={scan} label="Returning to">
            <Text style={styles.here}>
              {hereCount === 0 ? 'No assets are waiting to return to this room.' : `${hereCount} waiting to return to this room`}
            </Text>
          </RoomCard>
          <ScanCard scan={scan} doneWord="returned" submitTitle="Return Asset" />
        </>
      ) : null}
      <ScanEntries scan={scan} okLabel="Returned" failLabel="Not returned" />

      {overview ? (
        <Card>
          <View style={styles.listHead}>
            <Text style={styles.listTitle}>Assets to return</Text>
            <Text style={styles.count}>{items.length}</Text>
          </View>
          {items.length === 0 ? (
            <Text style={styles.empty}>No assets are in a Temporary Location.</Text>
          ) : (
            items.map((item) => <ReturnRow key={item.asset_id} item={item} />)
          )}
        </Card>
      ) : null}
    </Screen>
  );
}

function ReturnRow({ item }: { item: ReturnListItem }) {
  return (
    <View style={[styles.row, item.belongsHere && { backgroundColor: colors.teal50 }]}>
      <View style={styles.rowHead}>
        <Text style={styles.name}>{item.asset_name}</Text>
        {item.belongsHere ? <Badge label="This room" variant="success" /> : null}
      </View>
      {item.qr_code_id ? (
        <Text style={styles.qr}>{item.qr_code_id}</Text>
      ) : (
        <Text style={styles.problem}>No QR code. Generate one in the Master Asset List first.</Text>
      )}
      <Text style={styles.detail}>Now in: {item.currentPath ?? 'Unknown room'}</Text>
      {item.homePath ? (
        <Text style={styles.home}>Home Room: {item.homePath}</Text>
      ) : (
        <Text style={styles.problem}>Home Room not found. Check this asset on the web dashboard.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: colors.amber50,
    borderWidth: 1,
    borderColor: colors.amber300,
    borderRadius: radius.lg,
  },
  noticeText: { flex: 1, fontSize: 13, color: colors.amber900 },
  here: { fontSize: 13, fontWeight: '700', color: colors.teal700 },
  listHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate100,
  },
  listTitle: { fontSize: 15, fontWeight: '700', color: colors.slate800 },
  count: { fontSize: 13, fontWeight: '700', color: colors.teal700 },
  empty: { padding: 24, textAlign: 'center', color: colors.slate500 },
  row: { gap: 3, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.slate900 },
  qr: { fontFamily: MONO, fontSize: 12, color: colors.teal600 },
  detail: { fontSize: 13, color: colors.slate500 },
  home: { fontSize: 13, fontWeight: '700', color: colors.slate700 },
  problem: { fontSize: 13, color: colors.red700 },
});
