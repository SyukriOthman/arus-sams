import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import type { Asset } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { MONO } from '@/theme/typography';
import { canRequestDisposal, statusVariant } from './status';

export type AssetAction = 'requestDisposal' | 'approveDisposal' | 'rejectDisposal' | 'returnHome';

// One row of the PWA asset table (Sarawak_Refactoring), laid out as a card for phone screens.
// Row actions follow the PWA: Headmaster approve/reject on the Disposal Requests tab;
// otherwise Return Home (evacuated assets), QR view / Generate QR and Request Disposal.
// Edit Asset stays on the web dashboard.
function AssetCard({
  asset,
  locationPath,
  homePath,
  usage,
  canEdit,
  disposalReview,
  generating,
  busy,
  onOpenQr,
  onGenerateQr,
  onAction,
}: {
  asset: Asset;
  locationPath: string;
  homePath: string | null;
  usage?: string;
  /** PWA `canEdit` (Headmaster and Asset Teacher). */
  canEdit: boolean;
  /** Headmaster on the Disposal Requests tab. */
  disposalReview: boolean;
  generating: boolean;
  busy: boolean;
  onOpenQr: (asset: Asset) => void;
  onGenerateQr: (asset: Asset) => void;
  onAction: (asset: Asset, action: AssetAction) => void;
}) {
  const evacuated = Boolean(asset.home_location_id);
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
        <View style={styles.category}>
          <Text style={styles.categoryText}>{(asset.category || 'Uncategorized').toUpperCase()}</Text>
        </View>
        {usage ? (
          <Badge label={usage} variant={usage === 'In Use' ? 'success' : 'neutral'} />
        ) : (
          <Text style={styles.notAudited}>Not audited</Text>
        )}
      </View>

      {evacuated ? (
        <View style={{ gap: 4 }}>
          <View style={styles.locationRow}>
            <Ionicons name="location-outline" size={14} color={colors.amber700} />
            <Text style={styles.safeZone}>{locationPath || 'Safe Zone'}</Text>
          </View>
          <View style={styles.safePill}>
            <Ionicons name="shield-checkmark-outline" size={12} color={colors.amber800} />
            <Text style={styles.safePillText}>Temp Safe Zone</Text>
          </View>
          <Text style={styles.home}>
            Home: <Text style={{ fontWeight: '500' }}>{homePath || 'Original Room'}</Text>
          </Text>
        </View>
      ) : (
        <View style={styles.locationRow}>
          <Ionicons name="location-outline" size={14} color={colors.slate400} />
          <Text style={styles.location}>{locationPath || 'Unassigned'}</Text>
        </View>
      )}

      {canEdit ? (
        disposalReview ? (
          <View style={styles.actions}>
            <Button
              title="Approve"
              icon="checkmark-circle-outline"
              variant="secondary"
              compact
              disabled={busy}
              onPress={() => onAction(asset, 'approveDisposal')}
              style={{ flex: 1 }}
              accessibilityLabel="Approve Disposal"
            />
            <Button
              title="Reject"
              icon="close"
              variant="danger"
              compact
              disabled={busy}
              onPress={() => onAction(asset, 'rejectDisposal')}
              style={{ flex: 1 }}
              accessibilityLabel="Reject Disposal"
            />
          </View>
        ) : (
          <View style={styles.actions}>
            {evacuated ? (
              <IconAction icon="return-up-back-outline" color={colors.amber700} label="Return Asset to Home Room" disabled={busy} onPress={() => onAction(asset, 'returnHome')} />
            ) : null}
            {asset.qr_code_id ? (
              <IconAction icon="qr-code-outline" color={colors.teal600} label="View / Print QR Code" onPress={() => onOpenQr(asset)} />
            ) : (
              <Button
                title={generating ? 'Generating...' : 'Generate QR'}
                icon="qr-code-outline"
                variant="secondary"
                compact
                loading={generating}
                onPress={() => onGenerateQr(asset)}
              />
            )}
            {canRequestDisposal(asset.status) ? (
              <IconAction icon="trash-outline" color={colors.red600} label="Request Disposal" disabled={busy} onPress={() => onAction(asset, 'requestDisposal')} />
            ) : null}
          </View>
        )
      ) : null}
    </View>
  );
}

function IconAction({
  icon,
  color,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: colors.slate100 }, disabled && { opacity: 0.5 }]}
    >
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

export default memo(AssetCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.8)',
    padding: 14,
    gap: 8,
    shadowColor: colors.slate900,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  qrBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  qrText: { fontFamily: MONO, fontWeight: '800', color: colors.teal600, fontSize: 14 },
  name: { fontSize: 15, fontWeight: '700', color: colors.slate900 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  category: {
    backgroundColor: colors.slate100,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.8)',
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  categoryText: { fontSize: 11, fontWeight: '700', color: colors.slate700, letterSpacing: 0.5 },
  notAudited: { fontSize: 12, fontStyle: 'italic', color: colors.slate400 },
  locationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  location: { fontSize: 13, fontWeight: '500', color: colors.slate700, flex: 1 },
  safeZone: { fontSize: 13, fontWeight: '700', color: colors.amber900, flex: 1 },
  safePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: colors.amber100,
    borderWidth: 1,
    borderColor: colors.amber300,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  safePillText: { fontSize: 11, fontWeight: '700', color: colors.amber800 },
  home: { fontSize: 12, color: colors.slate500 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.slate100,
  },
  iconBtn: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
