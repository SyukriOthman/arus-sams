import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { useIsFocused } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { scanFromURLAsync } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/features/auth/AuthProvider';
import { canAudit } from '@/features/auth/roles';
import QrScanner from '@/features/audit/QrScanner';
import AuditForm, { type AuditFormValues } from '@/features/audit/AuditForm';
import RecentAudits from '@/features/audit/RecentAudits';
import { CONDITION_BADGE } from '@/features/audit/constants';
import {
  deleteLocalPhoto,
  fetchTodaysAudits,
  lookupAssetByQr,
  submitAudit,
  type AuditAsset,
  type RecentAudit,
} from '@/features/audit/api';
import { Screen } from '@/components/ui/Screen';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import ErrorBox from '@/components/ui/ErrorBox';
import { colors, radius } from '@/theme/colors';
import { MONO } from '@/theme/typography';

type InputTab = 'camera' | 'upload' | 'manual';

// Port of PWA pages/MobileAudit.jsx ("QR Audit Input").
// Camera uses the native scanner (expo-camera) instead of html5-qrcode.
export default function AuditScreen() {
  const { staff, role } = useAuth();
  const focused = useIsFocused();

  const [inputTab, setInputTab] = useState<InputTab>('camera');
  const [cameraActive, setCameraActive] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [asset, setAsset] = useState<AuditAsset | null>(null);
  const [locationPath, setLocationPath] = useState('');
  const [assetLoading, setAssetLoading] = useState(false);
  const [assetError, setAssetError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    assetName: string;
    qrId: string | null;
    condition: string;
    time: string;
    keptStatus: string | null;
  } | null>(null);
  const [formKey, setFormKey] = useState(0);

  const [recentAudits, setRecentAudits] = useState<RecentAudit[]>([]);

  const loadRecent = useCallback(async () => {
    if (staff?.id) setRecentAudits(await fetchTodaysAudits(staff.id));
  }, [staff?.id]);

  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  // Turn the camera off when leaving the screen, changing tabs, or once an asset is found.
  useEffect(() => {
    if (!focused || inputTab !== 'camera' || asset) setCameraActive(false);
  }, [focused, inputTab, asset]);

  if (!canAudit(role)) {
    return (
      <Screen>
        <ErrorBox title="Not available for your role" message="QR auditing is for Headmasters and Asset Teachers." />
      </Screen>
    );
  }

  const lookupAsset = async (qrValue: string) => {
    if (!qrValue) return;
    setCameraActive(false);
    setAssetLoading(true);
    setAssetError(null);
    try {
      const res = await lookupAssetByQr(qrValue);
      setAsset(res.asset);
      setLocationPath(res.locationPath);
    } catch (e) {
      setAssetError((e as Error).message);
    } finally {
      setAssetLoading(false);
    }
  };

  // "Upload" tab: decode a QR code from a gallery image (PWA used html5-qrcode scanFile).
  const handleUpload = async () => {
    setUploadError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setUploadError('Allow photo access to scan a QR code from an image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled || !result.assets?.[0]) return;
    const uri = result.assets[0].uri;
    setUploadLoading(true);
    try {
      const found = await scanFromURLAsync(uri, ['qr']);
      if (!found.length || !found[0].data) throw new Error('none');
      await lookupAsset(found[0].data.trim().toUpperCase());
    } catch {
      setUploadError('No QR code detected in this image. Try a clearer photo or switch to the Type tab.');
    } finally {
      setUploadLoading(false);
      deleteLocalPhoto(uri);
    }
  };

  const handleReset = () => {
    setAsset(null);
    setAssetError(null);
    setLocationPath('');
    setSubmitError(null);
    setSubmitted(null);
    setManualInput('');
    setUploadError(null);
    setInputTab('camera');
    setFormKey((k) => k + 1);
  };

  const handleSubmit = async (values: AuditFormValues) => {
    if (!asset || !staff) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await submitAudit({ asset, staff, ...values });
      // Report MNFR16: the photo's local copy is removed once the audit is saved.
      deleteLocalPhoto(values.photo?.uri);
      await loadRecent();
      setSubmitted({
        assetName: asset.asset_name,
        qrId: asset.qr_code_id,
        condition: values.condition,
        time: `${res.inspectionDate} ${res.inspectionTime}`,
        keptStatus: res.keptStatus,
      });
    } catch (e) {
      setSubmitError('Failed to save audit: ' + (e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Success screen ──
  if (submitted) {
    const badge = CONDITION_BADGE[submitted.condition] ?? { bg: colors.slate100, text: colors.slate600 };
    return (
      <Screen>
        <Card>
          <View style={styles.successHead}>
            <View style={styles.successIcon}>
              <Ionicons name="checkmark" size={40} color={colors.white} />
            </View>
            <Text style={styles.successTitle}>Audit Submitted</Text>
            <Text style={styles.successTime}>{submitted.time}</Text>
          </View>
          <View style={{ padding: 16, gap: 12 }}>
            <View style={styles.successInfo}>
              <Text style={styles.assetName}>{submitted.assetName}</Text>
              {submitted.qrId ? <Text style={styles.qrId}>{submitted.qrId}</Text> : null}
              <View style={[styles.pill, { backgroundColor: badge.bg }]}>
                <Text style={[styles.pillText, { color: badge.text }]}>{submitted.condition}</Text>
              </View>
              {submitted.keptStatus ? (
                <Text style={styles.keptStatus}>Audit saved. The status stays {submitted.keptStatus}.</Text>
              ) : null}
            </View>
            <View style={styles.row}>
              <Button title="Scan Next" icon="camera-outline" onPress={handleReset} style={{ flex: 1 }} compact />
              <Button
                title="History"
                icon="list-outline"
                variant="outline"
                onPress={() => {
                  loadRecent();
                  handleReset();
                }}
                style={{ flex: 1 }}
                compact
              />
            </View>
          </View>
        </Card>
        <RecentAudits audits={recentAudits} />
      </Screen>
    );
  }

  // ── Main screen ──
  return (
    <Screen>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <View style={styles.inline}>
            <Text style={styles.pageTitle}>QR Audit Input</Text>
            <View style={styles.qrTag}>
              <Text style={styles.qrTagText}>QR-Based</Text>
            </View>
          </View>
          <Text style={styles.pageSubtitle}>Scan an asset QR code to begin the audit.</Text>
        </View>
        {recentAudits.length > 0 && !asset ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.todayLabel}>Today</Text>
            <Text style={styles.todayCount}>{recentAudits.length}</Text>
            <Text style={styles.todayLabel}>audits</Text>
          </View>
        ) : null}
      </View>

      {!asset ? (
        <Card>
          {/* Segmented control */}
          <View style={styles.segmentWrap}>
            <View style={styles.segment}>
              {(
                [
                  { key: 'camera', icon: 'camera-outline', label: 'Camera' },
                  { key: 'upload', icon: 'image-outline', label: 'Upload' },
                  { key: 'manual', icon: 'keypad-outline', label: 'Type' },
                ] as const
              ).map((t) => {
                const active = inputTab === t.key;
                return (
                  <Pressable
                    key={t.key}
                    onPress={() => setInputTab(t.key)}
                    style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Ionicons name={t.icon} size={18} color={active ? colors.teal600 : colors.slate500} />
                    <Text style={[styles.segmentText, active && { color: colors.teal600 }]}>{t.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {inputTab === 'camera' ? (
            cameraActive ? (
              <QrScanner
                active={cameraActive && focused}
                onScanned={lookupAsset}
                onStop={() => setCameraActive(false)}
                onTypeInstead={() => setInputTab('manual')}
              />
            ) : (
              <View style={{ padding: 16, gap: 12 }}>
                <View style={styles.scannerPlaceholder}>
                  <Ionicons name="scan-outline" size={72} color={colors.slate600} />
                  <Button title="Start Scanner" icon="camera-outline" onPress={() => setCameraActive(true)} style={styles.startBtn} />
                  <Text style={styles.placeholderHint}>Tap to activate rear camera</Text>
                </View>
                <Text style={styles.centerHint}>Point the camera at any asset QR tag — it detects automatically.</Text>
              </View>
            )
          ) : null}

          {inputTab === 'upload' ? (
            <View style={{ padding: 16, gap: 12 }}>
              <Pressable
                onPress={handleUpload}
                disabled={uploadLoading}
                style={[styles.uploadBox, uploadLoading && styles.uploadBoxBusy]}
                accessibilityRole="button"
              >
                {uploadLoading ? (
                  <>
                    <ActivityIndicator color={colors.teal500} />
                    <Text style={styles.uploadBusyText}>Scanning image for QR…</Text>
                  </>
                ) : (
                  <>
                    <View style={styles.uploadIcon}>
                      <Ionicons name="image-outline" size={30} color={colors.slate500} />
                    </View>
                    <Text style={styles.uploadTitle}>Tap to upload image</Text>
                    <Text style={styles.uploadSub}>PNG, JPG — containing a QR code</Text>
                    <Text style={styles.uploadSub}>Useful when camera is unavailable or for screenshot QR codes</Text>
                  </>
                )}
              </Pressable>
              {uploadError ? <ErrorBox message={uploadError} /> : null}
            </View>
          ) : null}

          {inputTab === 'manual' ? (
            <View style={{ padding: 16, gap: 12 }}>
              <View>
                <Text style={styles.manualLabel}>ENTER QR CODE ID</Text>
                <Text style={styles.manualSub}>Type the ID printed on the asset tag</Text>
              </View>
              <Input
                value={manualInput}
                onChangeText={(t) => setManualInput(t.toUpperCase())}
                placeholder="e.g. YBA1346-00001"
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={() => lookupAsset(manualInput.trim().toUpperCase())}
                style={styles.manualInput}
              />
              <Button
                title={assetLoading ? 'Searching…' : 'Search Asset'}
                onPress={() => lookupAsset(manualInput.trim().toUpperCase())}
                disabled={!manualInput.trim()}
                loading={assetLoading}
              />
              <Text style={styles.centerHint}>
                Format: <Text style={{ fontFamily: MONO }}>SCHOOLCODE-00000</Text>
              </Text>
            </View>
          ) : null}
        </Card>
      ) : null}

      {assetLoading && inputTab !== 'manual' ? (
        <Card style={{ padding: 32, alignItems: 'center', gap: 8 }}>
          <ActivityIndicator color={colors.teal500} />
          <Text style={styles.loadingTitle}>Looking up asset…</Text>
          <Text style={styles.loadingSub}>Checking QR database</Text>
        </Card>
      ) : null}

      {assetError && !asset ? (
        <Card>
          <View style={styles.notFoundHead}>
            <Text style={styles.notFoundTitle}>Asset Not Found</Text>
          </View>
          <View style={{ padding: 16, gap: 12 }}>
            <Text style={styles.notFoundText}>{assetError}</Text>
            <View style={styles.row}>
              <Button
                title="Scan Again"
                icon="camera-outline"
                compact
                style={{ flex: 1 }}
                onPress={() => {
                  setAssetError(null);
                  setInputTab('camera');
                  setCameraActive(true);
                }}
              />
              <Button
                title="Type ID"
                icon="keypad-outline"
                variant="outline"
                compact
                style={{ flex: 1 }}
                onPress={() => {
                  setAssetError(null);
                  setInputTab('manual');
                }}
              />
            </View>
          </View>
        </Card>
      ) : null}

      {asset ? (
        <>
          <Card>
            <View style={styles.foundHead}>
              <Text style={styles.foundTitle}>✓ Asset Found</Text>
              <View
                style={[
                  styles.foundStatus,
                  {
                    backgroundColor:
                      asset.status === 'Active' ? colors.green400 : asset.status === 'Lost' ? colors.orange400 : 'rgba(255,255,255,0.2)',
                  },
                ]}
              >
                <Text style={styles.foundStatusText}>{asset.status}</Text>
              </View>
            </View>
            <View style={{ padding: 16, gap: 12 }}>
              <View>
                <Text style={styles.assetName}>{asset.asset_name}</Text>
                {asset.qr_code_id ? <Text style={styles.qrId}>{asset.qr_code_id}</Text> : null}
                {asset.registration_no ? <Text style={styles.regNo}>{asset.registration_no}</Text> : null}
              </View>
              <View style={styles.infoGrid}>
                <View style={styles.infoTile}>
                  <Text style={styles.infoLabel}>Category</Text>
                  <Text style={styles.infoValue}>{asset.category || '—'}</Text>
                </View>
                <View style={styles.infoTile}>
                  <Text style={styles.infoLabel}>CSP Height</Text>
                  {/* FIX vs PWA: csp_height is stored in metres (asset form "CSP Height (m)"); the PWA showed "cm". */}
                  <Text style={styles.infoValue}>{asset.csp_height != null ? `${asset.csp_height} m` : '—'}</Text>
                </View>
                <View style={[styles.infoTile, { flexBasis: '100%' }]}>
                  <Text style={styles.infoLabel}>Location</Text>
                  <Text style={styles.infoValue}>{locationPath}</Text>
                </View>
              </View>
              <Button title="✕ Scan Different Asset" variant="outline" onPress={handleReset} compact />
            </View>
          </Card>

          <AuditForm
            key={formKey}
            inspectorName={staff?.full_name ?? ''}
            submitting={submitting}
            submitError={submitError}
            onSubmit={handleSubmit}
          />
        </>
      ) : null}

      {recentAudits.length > 0 && !asset ? <RecentAudits audits={recentAudits} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: colors.slate800 },
  pageSubtitle: { fontSize: 14, color: colors.slate500, marginTop: 4 },
  qrTag: { backgroundColor: colors.teal100, paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.full },
  qrTagText: { fontSize: 11, fontWeight: '700', color: colors.teal700 },
  todayLabel: { fontSize: 11, color: colors.slate400 },
  todayCount: { fontSize: 24, fontWeight: '800', color: colors.teal600 },
  segmentWrap: { padding: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  segment: { flexDirection: 'row', backgroundColor: colors.slate100, padding: 4, borderRadius: radius.lg, gap: 4 },
  segmentBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 8, borderRadius: radius.md, minHeight: 48 },
  segmentBtnActive: { backgroundColor: colors.white, shadowColor: colors.black, shadowOpacity: 0.06, shadowRadius: 2, elevation: 1 },
  segmentText: { fontSize: 12, fontWeight: '700', color: colors.slate500 },
  scannerPlaceholder: {
    backgroundColor: colors.slate900,
    borderRadius: radius.xl,
    minHeight: 300,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 20,
  },
  startBtn: { alignSelf: 'stretch', backgroundColor: colors.teal500, borderColor: colors.teal500 },
  placeholderHint: { color: colors.slate400, fontSize: 12 },
  centerHint: { fontSize: 12, color: colors.slate400, textAlign: 'center' },
  uploadBox: {
    minHeight: 240,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.slate300,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 6,
  },
  uploadBoxBusy: { borderColor: colors.teal400, backgroundColor: colors.teal50 },
  uploadBusyText: { fontSize: 14, fontWeight: '700', color: colors.teal600, marginTop: 8 },
  uploadIcon: { width: 64, height: 64, borderRadius: radius.xl, backgroundColor: colors.slate100, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  uploadTitle: { fontSize: 14, fontWeight: '700', color: colors.slate700 },
  uploadSub: { fontSize: 12, color: colors.slate400, textAlign: 'center' },
  manualLabel: { fontSize: 12, fontWeight: '700', color: colors.slate500, letterSpacing: 0.8 },
  manualSub: { fontSize: 12, color: colors.slate400, marginTop: 2 },
  manualInput: { fontFamily: MONO, fontSize: 16, letterSpacing: 2, minHeight: 52 },
  loadingTitle: { fontSize: 14, fontWeight: '700', color: colors.slate600 },
  loadingSub: { fontSize: 12, color: colors.slate400 },
  notFoundHead: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.red50, borderBottomWidth: 1, borderBottomColor: colors.red200 },
  notFoundTitle: { fontSize: 14, fontWeight: '700', color: colors.red700 },
  notFoundText: { fontSize: 14, color: colors.slate600 },
  foundHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.teal600 },
  foundTitle: { color: colors.white, fontSize: 14, fontWeight: '700', flex: 1 },
  foundStatus: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 2 },
  foundStatusText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  assetName: { fontSize: 16, fontWeight: '700', color: colors.slate900 },
  qrId: { fontFamily: MONO, color: colors.teal600, fontSize: 14, marginTop: 4 },
  regNo: { fontSize: 12, color: colors.slate400, marginTop: 2 },
  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  infoTile: { flexBasis: '48%', flexGrow: 1, backgroundColor: colors.slate50, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate100, padding: 12 },
  infoLabel: { fontSize: 12, color: colors.slate400, fontWeight: '500', marginBottom: 2 },
  infoValue: { fontSize: 13, color: colors.slate800, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  successHead: { backgroundColor: colors.teal600, padding: 28, alignItems: 'center' },
  successIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  successTitle: { fontSize: 20, fontWeight: '800', color: colors.white },
  successTime: { fontSize: 13, color: colors.teal100, marginTop: 4 },
  successInfo: { backgroundColor: colors.slate50, borderRadius: radius.lg, padding: 14, gap: 6 },
  pill: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 4, marginTop: 4 },
  pillText: { fontSize: 12, fontWeight: '700' },
  keptStatus: { fontSize: 13, color: colors.slate600 },
});
