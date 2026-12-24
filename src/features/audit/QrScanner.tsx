import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import Button from '@/components/ui/Button';
import { colors, radius } from '@/theme/colors';

const BOX = 220;
const CORNER = 48;
const STROKE = 4;

// Corner brackets + moving scan line, same look as ScannerOverlay in PWA MobileAudit.jsx.
function ScannerOverlay({ scanning }: { scanning: boolean }) {
  const color = scanning ? colors.teal400 : colors.slate500;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!scanning) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(progress, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [scanning, progress]);

  const corner = (pos: object) => [styles.corner, { borderColor: color }, pos];
  return (
    <View style={styles.overlay} pointerEvents="none">
      <View style={{ width: BOX, height: BOX }}>
        <View style={corner({ top: 0, left: 0, borderTopWidth: STROKE, borderLeftWidth: STROKE, borderTopLeftRadius: 6 })} />
        <View style={corner({ top: 0, right: 0, borderTopWidth: STROKE, borderRightWidth: STROKE, borderTopRightRadius: 6 })} />
        <View style={corner({ bottom: 0, left: 0, borderBottomWidth: STROKE, borderLeftWidth: STROKE, borderBottomLeftRadius: 6 })} />
        <View style={corner({ bottom: 0, right: 0, borderBottomWidth: STROKE, borderRightWidth: STROKE, borderBottomRightRadius: 6 })} />
        {scanning ? (
          <Animated.View
            style={[
              styles.scanLine,
              { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [BOX * 0.15, BOX * 0.85] }) }] },
            ]}
          />
        ) : null}
      </View>
    </View>
  );
}

// Continuous mode: the same code is ignored for this long, so one label is not read twice.
const REPEAT_MS = 3000;

/**
 * Native replacement for the html5-qrcode camera in the PWA (report Section 2.6.6).
 * Calls onScanned once per scan with the decoded QR text, trimmed and upper-cased.
 * With `continuous`, the camera keeps scanning after each code and pauses while `busy`.
 */
export default function QrScanner({
  active,
  continuous = false,
  busy = false,
  hint = 'Hold QR code steady within the brackets',
  onScanned,
  onStop,
  onTypeInstead,
}: {
  active: boolean;
  continuous?: boolean;
  busy?: boolean;
  hint?: string;
  onScanned: (value: string) => void;
  onStop: () => void;
  onTypeInstead: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const lockRef = useRef(false);
  const lastRef = useRef({ value: '', at: 0 });

  useEffect(() => {
    if (active) lockRef.current = false;
    else setReady(false);
  }, [active]);

  const handleScan = (result: BarcodeScanningResult) => {
    if (!result.data) return;
    const value = result.data.trim().toUpperCase();
    if (continuous) {
      const now = Date.now();
      const repeat = value === lastRef.current.value && now - lastRef.current.at < REPEAT_MS;
      // A label that stays in view keeps refreshing the time, so it is only read once.
      if (repeat) lastRef.current.at = now;
      if (repeat || busy) return;
      lastRef.current = { value, at: now };
      onScanned(value);
      return;
    }
    if (lockRef.current) return;
    lockRef.current = true;
    onScanned(value);
  };

  if (!permission) return <View style={styles.placeholder} />;

  if (!permission.granted) {
    return (
      <View style={styles.permissionBox}>
        <View style={styles.errorBox}>
          <Text style={styles.errorTitle}>Camera access needed</Text>
          <Text style={styles.errorText}>
            {permission.canAskAgain
              ? 'Allow camera access to scan asset QR codes.'
              : 'Camera permission was denied. Allow it in your phone settings, or type the QR ID instead.'}
          </Text>
        </View>
        <View style={styles.row}>
          {permission.canAskAgain ? (
            <Button title="Allow Camera" onPress={requestPermission} style={{ flex: 1 }} compact />
          ) : (
            <Button title="Open Settings" onPress={() => Linking.openSettings()} style={{ flex: 1 }} compact />
          )}
          <Button title="Type Instead" variant="outline" onPress={onTypeInstead} style={{ flex: 1 }} compact />
        </View>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.cameraWrap}>
        {active ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleScan}
            onCameraReady={() => setReady(true)}
            onMountError={() => setReady(false)}
          />
        ) : null}
        <ScannerOverlay scanning={active && ready} />
        <View style={styles.statusBar}>
          <View style={[styles.statusPill, { backgroundColor: ready ? colors.teal500 : 'rgba(30,41,59,0.85)' }]}>
            <Text style={[styles.statusText, { color: ready ? colors.white : colors.slate300 }]}>
              {busy ? 'Saving…' : ready ? '● Scanning…' : 'Starting…'}
            </Text>
          </View>
          <Button title="Stop" variant="outline" compact onPress={onStop} style={styles.stopBtn} />
        </View>
      </View>
      <Text style={styles.hint}>{ready ? hint : 'Camera starting…'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { height: 320, backgroundColor: colors.slate900 },
  cameraWrap: { height: 340, backgroundColor: colors.slate900, overflow: 'hidden' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: CORNER, height: CORNER },
  scanLine: { position: 'absolute', left: 16, right: 16, height: 2, backgroundColor: colors.teal400 },
  statusBar: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.full },
  statusText: { fontSize: 12, fontWeight: '700' },
  stopBtn: { minHeight: 36, paddingVertical: 4, backgroundColor: 'rgba(255,255,255,0.9)' },
  hint: { fontSize: 12, color: colors.slate400, textAlign: 'center', paddingVertical: 12 },
  permissionBox: { padding: 16, gap: 12 },
  errorBox: { padding: 14, backgroundColor: colors.red50, borderColor: colors.red200, borderWidth: 1, borderRadius: radius.lg },
  errorTitle: { fontSize: 14, fontWeight: '700', color: colors.red700, marginBottom: 2 },
  errorText: { fontSize: 13, color: colors.red600 },
  row: { flexDirection: 'row', gap: 10 },
});
