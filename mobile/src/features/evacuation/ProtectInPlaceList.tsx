import { StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import Badge from '@/components/ui/Badge';
import Card from '@/components/ui/Card';
import type { EvacuationLocation } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { MONO } from '@/theme/typography';
import { getLocationHierarchy, type ProtectInPlaceAsset } from './api';

// Port of the "Protect-in-Place Assets" section in PWA EvacuationTracker.jsx. Shown with or without an evacuation.
export default function ProtectInPlaceList({
  assets,
  locationMap,
}: {
  /** Null when the list could not be loaded. */
  assets: ProtectInPlaceAsset[] | null;
  locationMap: Record<number, EvacuationLocation>;
}) {
  if (assets?.length === 0) return null;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Protect-in-Place Assets{assets ? ` (${assets.length})` : ''}</Text>
        <Badge label="Non-Movable" variant="warning" />
        <Text style={styles.subtitle}>
          {assets
            ? 'Not on the evacuation list. Raise, sandbag or cover these assets in their rooms.'
            : 'This list could not be loaded. Refresh to try again.'}
        </Text>
      </View>
      {assets?.map((asset) => {
        const { roomName, parentPath } = getLocationHierarchy(
          asset.location_id != null ? (locationMap[asset.location_id] ?? null) : null,
          locationMap,
        );
        return (
          <View key={asset.asset_id} style={styles.row}>
            <Text style={styles.name}>{asset.asset_name}</Text>
            <Text style={styles.qr}>{asset.qr_code_id || asset.asset_id}</Text>
            <Text style={styles.place}>{parentPath ? `${parentPath} › ${roomName}` : roomName}</Text>
            <Text style={styles.reason}>{asset.immovable_reason?.trim() || 'Marked immovable'}</Text>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderTopWidth: 4, borderTopColor: colors.amber500 },
  head: { padding: 14, gap: 6, backgroundColor: colors.amber50, borderBottomWidth: 1, borderBottomColor: colors.amber200 },
  title: { fontSize: 16, fontWeight: '700', color: colors.slate800 },
  subtitle: { fontSize: 13, color: colors.slate600 },
  row: { padding: 14, gap: 4, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  name: { fontSize: 15, fontWeight: '700', color: colors.slate900 },
  qr: { fontFamily: MONO, fontSize: 11, color: colors.slate600 },
  place: { fontSize: 13, color: colors.slate500 },
  reason: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 13,
    fontWeight: '500',
    color: colors.amber900,
    backgroundColor: colors.amber100,
    borderWidth: 1,
    borderColor: colors.amber200,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
});
