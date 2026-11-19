import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import type { Asset } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { statusVariant } from './status';

// One row of the PWA asset table, laid out as a card for phone screens.
function AssetCard({
  asset,
  locationPath,
  usage,
  canManageQr,
  generating,
  onOpenQr,
  onGenerateQr,
}: {
  asset: Asset;
  locationPath: string;
  usage?: string;
  canManageQr: boolean;
  generating: boolean;
  onOpenQr: (asset: Asset) => void;
  onGenerateQr: (asset: Asset) => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        {asset.qr_code_id ? (
          <Pressable
            onPress={() => onOpenQr(asset)}
            style={styles.qrBtn}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Show QR code ${asset.qr_code_id}`}
          >
            <Ionicons name="qr-code-outline" size={16} color={colors.teal600} />
            <Text style={styles.qrText}>{asset.qr_code_id}</Text>
          </Pressable>
        ) : (
          <Badge label="No QR" variant="warning" />
        )}
        <Badge label={asset.status || 'Unknown'} variant={statusVariant(asset.status)} />
      </View>

      <Text style={styles.name}>{asset.asset_name}</Text>

      <View style={styles.metaRow}>
        <Badge label={asset.category || 'Uncategorized'} variant="neutral" />
        {usage ? (
          <Badge label={usage} variant={usage === 'In Use' ? 'success' : 'neutral'} />
        ) : (
          <Text style={styles.notAudited}>Not audited</Text>
        )}
      </View>

      <View style={styles.locationRow}>
        <Ionicons name="location-outline" size={14} color={colors.slate400} />
        <Text style={styles.location}>{locationPath || 'Unassigned'}</Text>
      </View>

      {canManageQr && !asset.qr_code_id ? (
        <Button
          title={generating ? 'Generating...' : 'Generate QR'}
          icon="qr-code-outline"
          variant="secondary"
          compact
          loading={generating}
          onPress={() => onGenerateQr(asset)}
          style={{ marginTop: 4 }}
        />
      ) : null}
    </View>
  );
}

export default memo(AssetCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.slate200,
    padding: 14,
    gap: 8,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  qrBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  qrText: { fontFamily: 'monospace', fontWeight: '800', color: colors.teal600, fontSize: 14 },
  name: { fontSize: 15, fontWeight: '700', color: colors.slate900 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  notAudited: { fontSize: 12, fontStyle: 'italic', color: colors.slate400 },
  locationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  location: { fontSize: 13, fontWeight: '500', color: colors.slate700, flex: 1 },
});
