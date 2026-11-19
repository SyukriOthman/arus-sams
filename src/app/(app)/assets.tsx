import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/features/auth/AuthProvider';
import { canApproveDisposal, canEditAssets, canManageQr as canManageQrFor } from '@/features/auth/roles';
import {
  approveDisposal,
  fetchAssetListData,
  generateQrId,
  rejectDisposal,
  requestDisposal,
  returnAssetToHome,
  saveGeneratedQr,
  subscribeAssetUpdates,
  type AssetListData,
} from '@/features/assets/api';
import { matchesTab, tabsFor, type Tab } from '@/features/assets/status';
import AssetAnalytics from '@/features/assets/AssetAnalytics';
import AssetCard, { type AssetAction } from '@/features/assets/AssetCard';
import QrModal from '@/features/assets/QrModal';
import QrImageRenderer from '@/features/assets/QrImageRenderer';
import { printAllLabels } from '@/features/assets/qrPrint';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import ErrorBox from '@/components/ui/ErrorBox';
import { LoadingText } from '@/components/ui/Screen';
import type { Asset } from '@/types/database';
import { colors, radius } from '@/theme/colors';

type SortField = 'created_at' | 'asset_name' | 'qr_code_id';
const SORTS: { field: SortField; label: string }[] = [
  { field: 'created_at', label: 'Newest' },
  { field: 'asset_name', label: 'Name' },
  { field: 'qr_code_id', label: 'Tag ID' },
];

// Port of PWA features/assets/AssetMasterList.jsx (Sarawak_Refactoring).
// Kept from the PWA: analytics, role-based status tabs (incl. Evacuated and the Headmaster's
// Disposal Requests), search, sorting, last usage status, live updates, QR modal, Generate QR,
// Print All QR, Request Disposal, Approve/Reject Disposal and Return Asset to Home Room.
// Registering, editing and SPPA CSV import stay on the web dashboard (report MFR11).
export default function AssetsScreen() {
  const { schoolId, role } = useAuth();
  const canManageQr = canManageQrFor(role);
  const canEdit = canEditAssets(role);
  const tabs = useMemo(() => tabsFor(role), [role]);

  const [data, setData] = useState<AssetListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('All');
  const [sortField, setSortField] = useState<SortField>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [qrAsset, setQrAsset] = useState<Asset | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [pendingQr, setPendingQr] = useState<{ asset: Asset; qrId: string; newNumber: number } | null>(null);
  const [busyAssetId, setBusyAssetId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!schoolId) return;
    try {
      setError(null);
      setData(await fetchAssetListData(schoolId));
    } catch (e) {
      setError('Could not load the asset list: ' + (e as Error).message);
    }
  }, [schoolId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  // Live updates: reload when any of this school's assets is updated (PWA Realtime channel).
  useEffect(() => {
    if (!schoolId) return;
    return subscribeAssetUpdates(schoolId, () => {
      load();
    });
  }, [schoolId, load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir(field === 'created_at' ? 'desc' : 'asc');
    }
  };

  const visible = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    const filtered = data.assets.filter(
      (a) =>
        matchesTab(a, tab) &&
        (!term || (a.asset_name || '').toLowerCase().includes(term) || (a.qr_code_id || '').toLowerCase().includes(term)),
    );
    return [...filtered].sort((a, b) => {
      const va = String(a[sortField] ?? '').toLowerCase();
      const vb = String(b[sortField] ?? '').toLowerCase();
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [data, search, tab, sortField, sortDir]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  // Step 1 of Generate QR: reserve the next ID, then render the image off-screen (step 2).
  const handleGenerateQr = async (asset: Asset) => {
    if (!schoolId || pendingQr) return;
    try {
      const { qrId, newNumber } = await generateQrId(schoolId);
      setPendingQr({ asset, qrId, newNumber });
    } catch (e) {
      Alert.alert('QR generation failed', (e as Error).message);
    }
  };

  // Step 2: the PNG is ready, so upload it and save the ID on the asset.
  const finishGenerateQr = async (pngBase64: string) => {
    if (!pendingQr || !schoolId) return;
    try {
      await saveGeneratedQr({
        schoolId,
        assetId: pendingQr.asset.asset_id,
        qrId: pendingQr.qrId,
        newNumber: pendingQr.newNumber,
        pngBase64,
      });
      showToast(`QR generated: ${pendingQr.qrId}`);
      await load();
    } catch (e) {
      Alert.alert('QR generation failed', (e as Error).message);
    } finally {
      setPendingQr(null);
    }
  };

  // Confirmation texts and results match the PWA (window.confirm / alert become native dialogs).
  const runAction = async (asset: Asset, action: AssetAction) => {
    setBusyAssetId(asset.asset_id);
    try {
      if (action === 'requestDisposal') {
        await requestDisposal(asset.asset_id);
        Alert.alert('Disposal requested', `Disposal requested for ${asset.asset_name}.`);
      } else if (action === 'approveDisposal') {
        await approveDisposal(asset.asset_id);
        Alert.alert('Disposal approved', `Disposal approved for ${asset.asset_name}.`);
      } else if (action === 'rejectDisposal') {
        await rejectDisposal(asset.asset_id);
        Alert.alert('Disposal rejected', `Disposal rejected for ${asset.asset_name}.`);
      } else {
        await returnAssetToHome(asset);
        showToast(`${asset.asset_name} returned to ${homePathOf(asset) || 'its original room'}`);
      }
      await load();
    } catch (e) {
      const what =
        action === 'requestDisposal'
          ? 'Failed to request disposal'
          : action === 'approveDisposal'
            ? 'Failed to approve disposal'
            : action === 'rejectDisposal'
              ? 'Failed to reject disposal'
              : 'Failed to restore asset location';
      Alert.alert(what, (e as Error).message);
    } finally {
      setBusyAssetId(null);
    }
  };

  const homePathOf = (asset: Asset) =>
    asset.home_location_id != null ? (data?.locationPaths[asset.home_location_id] ?? null) : null;

  const handleAction = (asset: Asset, action: AssetAction) => {
    const confirmText: Record<AssetAction, [string, string, string]> = {
      requestDisposal: ['Request Disposal', `Are you sure you want to request disposal for ${asset.asset_name}?`, 'Request'],
      approveDisposal: ['Approve Disposal', `Approve disposal for ${asset.asset_name}? This will permanently mark it as Disposed.`, 'Approve'],
      rejectDisposal: ['Reject Disposal', `Reject disposal request for ${asset.asset_name}? This will return it to Active status.`, 'Reject'],
      returnHome: [
        'Return Asset to Home Room',
        `Confirm that ${asset.asset_name} has been physically returned to ${homePathOf(asset) || 'its original room'}?`,
        'Confirm',
      ],
    };
    const [title, message, ok] = confirmText[action];
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: ok, style: action === 'approveDisposal' || action === 'requestDisposal' ? 'destructive' : 'default', onPress: () => runAction(asset, action) },
    ]);
  };

  const handlePrintAll = async () => {
    if (!data) return;
    setPrinting(true);
    try {
      await printAllLabels(data.assets, data.schoolName);
    } catch (e) {
      Alert.alert('Print failed', (e as Error).message);
    } finally {
      setPrinting(false);
    }
  };

  if (loading) return <LoadingText text="Loading master list..." />;

  const hasQrAssets = !!data?.assets.some((a) => a.qr_code_id);

  const header = (
    <View style={{ gap: 16, marginBottom: 12 }}>
      <Card style={{ padding: 16, gap: 12 }}>
        <View>
          <Text style={styles.title}>Asset Master List</Text>
          <Text style={styles.subtitle}>
            {canEdit
              ? 'Manage and track all physical assets registered to this school.'
              : 'View all physical assets registered to this school.'}
          </Text>
        </View>
        {hasQrAssets ? (
          <Button title="Print All QR" icon="print-outline" variant="secondary" compact onPress={handlePrintAll} loading={printing} />
        ) : null}
        {canManageQr ? (
          <Text style={styles.webHint}>Register, edit or import (SPPA CSV) assets on the web dashboard.</Text>
        ) : null}
      </Card>

      {error ? <ErrorBox message={error} /> : null}

      <AssetAnalytics assets={data?.assets ?? []} title="School Asset Health Overview" />

      <Card style={{ padding: 12, gap: 12 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {tabs.map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.chip, tab === t && styles.chipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: tab === t }}
            >
              <Text style={[styles.chipText, tab === t && styles.chipTextActive]}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Input
          placeholder="Search by name or QR..."
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>SORT</Text>
          {SORTS.map((s) => {
            const active = sortField === s.field;
            return (
              <Pressable key={s.field} onPress={() => handleSort(s.field)} style={[styles.sortBtn, active && styles.sortBtnActive]}>
                <Text style={[styles.sortText, active && styles.sortTextActive]}>{s.label}</Text>
                <Ionicons
                  name={active ? (sortDir === 'asc' ? 'chevron-up' : 'chevron-down') : 'swap-vertical'}
                  size={12}
                  color={active ? colors.teal600 : colors.slate400}
                />
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.count}>
          {visible.length} of {data?.assets.length ?? 0} assets
        </Text>
      </Card>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {toast ? (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.white} />
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      <FlatList
        data={visible}
        keyExtractor={(a) => a.asset_id}
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={styles.empty}>No assets match your search or filter.</Text>}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal600} colors={[colors.teal600]} />}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={10}
        renderItem={({ item }) => (
          <AssetCard
            asset={item}
            locationPath={(item.location_id != null && data?.locationPaths[item.location_id]) || ''}
            homePath={homePathOf(item)}
            usage={data?.lastUsage[item.asset_id]}
            canEdit={canEdit}
            disposalReview={tab === 'Disposal Requests' && canApproveDisposal(role)}
            generating={pendingQr?.asset.asset_id === item.asset_id}
            busy={busyAssetId === item.asset_id}
            onOpenQr={setQrAsset}
            onGenerateQr={handleGenerateQr}
            onAction={handleAction}
          />
        )}
      />

      {qrAsset ? (
        <QrModal
          asset={qrAsset}
          locationPath={(qrAsset.location_id != null && data?.locationPaths[qrAsset.location_id]) || 'Unassigned'}
          schoolName={data?.schoolName ?? ''}
          onClose={() => setQrAsset(null)}
        />
      ) : null}

      {pendingQr ? (
        <QrImageRenderer
          value={pendingQr.qrId}
          onReady={finishGenerateQr}
          onError={(e) => {
            setPendingQr(null);
            Alert.alert('QR generation failed', e.message);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: colors.slate800 },
  subtitle: { fontSize: 14, color: colors.slate500, marginTop: 4 },
  webHint: { fontSize: 12, color: colors.slate400 },
  chip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.full, backgroundColor: colors.slate100, minHeight: 38 },
  chipActive: { backgroundColor: colors.teal600 },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.slate600 },
  chipTextActive: { color: colors.white },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  sortLabel: { fontSize: 11, fontWeight: '700', color: colors.slate400, letterSpacing: 0.5 },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.slate200,
    minHeight: 36,
  },
  sortBtnActive: { borderColor: colors.teal500, backgroundColor: colors.teal50 },
  sortText: { fontSize: 12, fontWeight: '700', color: colors.slate500 },
  sortTextActive: { color: colors.teal600 },
  count: { fontSize: 12, color: colors.slate400 },
  empty: { textAlign: 'center', color: colors.slate500, padding: 32 },
  toast: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.teal600,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radius.lg,
  },
  toastText: { color: colors.white, fontWeight: '700', fontSize: 14 },
});
