import { useRef, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import Button from '@/components/ui/Button';
import type { Asset } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { qrToBase64, shareQrPng, type QrSvgRef } from './qrImage';
import { printSingleLabel } from './qrPrint';
import { MONO } from '@/theme/typography';

// Port of the QrModal in PWA features/assets/AssetMasterList.jsx.
// "Download PNG" becomes "Share PNG" (share sheet), "Print Label" uses the phone's print dialog.
export default function QrModal({
  asset,
  locationPath,
  schoolName,
  onClose,
}: {
  asset: Asset;
  locationPath: string;
  schoolName: string;
  onClose: () => void;
}) {
  const svgRef = useRef<QrSvgRef>(null);
  const [busy, setBusy] = useState<'share' | 'print' | null>(null);

  const handleShare = async () => {
    setBusy('share');
    try {
      const base64 = await qrToBase64(svgRef.current);
      await shareQrPng(base64, asset.qr_code_id!);
    } catch (e) {
      Alert.alert('Could not share QR', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    setBusy('print');
    try {
      await printSingleLabel(asset, locationPath, schoolName);
    } catch (e) {
      Alert.alert('Could not print label', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close QR code">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Asset QR Code</Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.slate400} />
            </Pressable>
          </View>

          <View style={styles.body}>
            <View style={styles.qrWrap}>
              {asset.qr_code_id ? (
                <QRCode
                  value={asset.qr_code_id}
                  size={200}
                  quietZone={8}
                  color="#000000"
                  backgroundColor="#ffffff"
                  getRef={(c) => {
                    svgRef.current = c;
                  }}
                />
              ) : null}
            </View>

            <Text style={styles.qrId}>{asset.qr_code_id}</Text>
            {asset.registration_no ? <Text style={styles.regNo}>{asset.registration_no}</Text> : null}

            <View style={styles.details}>
              <Text style={styles.assetName}>{asset.asset_name}</Text>
              {asset.category ? <Text style={styles.detailText}>{asset.category}</Text> : null}
              {locationPath ? <Text style={styles.detailMuted}>{locationPath}</Text> : null}
              {schoolName ? <Text style={styles.detailMuted}>{schoolName}</Text> : null}
            </View>

            <View style={styles.actions}>
              <Button title="Share PNG" icon="share-outline" onPress={handleShare} loading={busy === 'share'} style={{ flex: 1 }} compact />
              <Button title="Print Label" icon="print-outline" variant="secondary" onPress={handlePrint} loading={busy === 'print'} style={{ flex: 1 }} compact />
            </View>
            <Button title="Close" variant="secondary" onPress={onClose} compact />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate200,
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: colors.slate800 },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 18, gap: 12 },
  qrWrap: { alignItems: 'center', padding: 8, borderWidth: 1, borderColor: colors.slate100, borderRadius: radius.lg, alignSelf: 'center' },
  qrId: { fontFamily: MONO, fontWeight: '800', color: colors.teal600, fontSize: 18, textAlign: 'center', letterSpacing: 1 },
  regNo: { fontSize: 12, color: colors.slate400, textAlign: 'center', marginTop: -6 },
  details: { backgroundColor: colors.slate50, borderRadius: radius.lg, padding: 12, gap: 3 },
  assetName: { fontSize: 14, fontWeight: '700', color: colors.slate800 },
  detailText: { fontSize: 12, color: colors.slate500 },
  detailMuted: { fontSize: 12, color: colors.slate400 },
  actions: { flexDirection: 'row', gap: 10 },
});
