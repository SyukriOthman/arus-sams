import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorBox from '@/components/ui/ErrorBox';
import Input from '@/components/ui/Input';
import { PageHeader, Screen } from '@/components/ui/Screen';
import QrScanner from '@/features/audit/QrScanner';
import { emitEvacuationGenerated } from '@/features/evacuation/api';
import { colors, radius } from '@/theme/colors';
import { MONO } from '@/theme/typography';
import { moveScannedAsset, startMoveSession, type MoveActor, type MoveSession } from './api';

type ScanEntry = { key: number; ok: boolean; title: string; detail: string };

const errorText = (e: unknown) => (e as { message?: string })?.message || 'Something went wrong. Check your connection and try again.';

/**
 * Batch move: carry the assets to the room, scan the room QR once, then scan each asset.
 * Every scan is saved immediately, so nothing is lost if the app closes halfway.
 */
export default function MoveAssets({ actor }: { actor: MoveActor }) {
  const focused = useIsFocused();
  const [session, setSession] = useState<MoveSession | null>(null);
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [cameraOn, setCameraOn] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const nextKey = useRef(0);

  useEffect(() => {
    if (!focused) setCameraOn(false);
  }, [focused]);

  const addEntry = (entry: Omit<ScanEntry, 'key'>) => setEntries((prev) => [{ ...entry, key: nextKey.current++ }, ...prev]);

  const handleCode = async (raw: string) => {
    const code = raw.trim().toUpperCase();
    if (!code || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (!session) {
        setRoomError(null);
        setSession(await startMoveSession(code, actor));
      } else {
        const res = await moveScannedAsset(code, session, actor);
        addEntry({ ok: true, title: res.assetName, detail: `${res.qrId} · ${res.note}` });
        if (session.mode === 'flood') emitEvacuationGenerated();
      }
      setTyped('');
    } catch (e) {
      if (session) addEntry({ ok: false, title: code, detail: errorText(e) });
      else setRoomError(errorText(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const changeRoom = () => {
    setSession(null);
    setEntries([]);
    setRoomError(null);
    setTyped('');
  };

  const flood = session?.mode === 'flood';
  const latest = entries[0];
  const movedCount = entries.filter((e) => e.ok).length;

  return (
    <Screen>
      <PageHeader title="Move Assets" subtitle="Bring the assets to the new room. Scan the room once, then scan each asset." />

      {session ? (
        <Card style={[styles.roomCard, flood && { borderColor: colors.red300 }]}>
          <View style={styles.badges}>
            <Badge label={flood ? 'Flood move · temporary' : 'Normal move · permanent'} variant={flood ? 'danger' : 'brand'} />
            {session.room.isSafeZone ? <Badge label="Safe Zone" variant="success" icon="shield-checkmark-outline" /> : null}
          </View>
          <Text style={styles.moveInto}>Moving into</Text>
          <Text style={styles.roomName}>{session.room.name}</Text>
          <Text style={styles.roomPath}>{session.room.path}</Text>
          {flood && !session.room.isSafeZone ? (
            <View style={styles.warnBox} accessibilityRole="alert">
              <Ionicons name="warning-outline" size={18} color={colors.amber800} />
              <Text style={styles.warnText}>
                This room is not a flood safe zone. Use a safe zone if you can. If you continue, assets are recorded here.
              </Text>
            </View>
          ) : null}
          <Button title="Change Room" icon="swap-horizontal-outline" variant="secondary" compact disabled={busy} onPress={changeRoom} />
        </Card>
      ) : null}

      <Card>
        <View style={styles.stepHead}>
          <Text style={styles.stepTitle}>{session ? 'Step 2: Scan the assets' : 'Step 1: Scan the room'}</Text>
          {session ? <Text style={styles.count}>{movedCount} moved</Text> : null}
        </View>

        {cameraOn && focused ? (
          <QrScanner
            // The scanner stays mounted between steps, so a room QR still in view is not read as an asset.
            active
            continuous
            busy={busy}
            hint={
              latest
                ? `${latest.ok ? '✓' : '✕'} ${latest.title}: ${latest.detail}`
                : session
                  ? 'Now scan the first asset QR'
                  : 'Point at the QR label on the room'
            }
            onScanned={handleCode}
            onStop={() => setCameraOn(false)}
            onTypeInstead={() => {
              setCameraOn(false);
              setTyping(true);
            }}
          />
        ) : (
          <View style={{ padding: 16 }}>
            <Button title={session ? 'Scan Assets' : 'Scan Room'} icon="qr-code-outline" onPress={() => setCameraOn(true)} />
          </View>
        )}

        <View style={styles.typeArea}>
          {typing ? (
            <>
              <Input
                label={session ? 'Asset QR ID' : 'Room QR ID'}
                value={typed}
                onChangeText={(t) => setTyped(t.toUpperCase())}
                placeholder={session ? 'e.g. YBA1346-00001' : 'e.g. YBA1346-LOC-00012'}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={() => handleCode(typed)}
                style={{ fontFamily: MONO }}
              />
              <Button
                title={session ? 'Move Asset' : 'Use Room'}
                compact
                loading={busy}
                disabled={!typed.trim()}
                onPress={() => handleCode(typed)}
              />
            </>
          ) : (
            <Button title="Label damaged? Type the ID" variant="ghost" compact onPress={() => setTyping(true)} />
          )}
          {roomError ? <ErrorBox message={roomError} /> : null}
        </View>
      </Card>

      {entries.length > 0 ? (
        <Card>
          <View style={styles.stepHead}>
            <Text style={styles.stepTitle}>Scanned here</Text>
          </View>
          {entries.map((e) => (
            <View key={e.key} style={[styles.entry, !e.ok && { backgroundColor: colors.red50 }]}>
              <Ionicons
                name={e.ok ? 'checkmark-circle' : 'close-circle'}
                size={22}
                color={e.ok ? colors.emerald600 : colors.red600}
                accessibilityLabel={e.ok ? 'Moved' : 'Not moved'}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.entryTitle}>{e.title}</Text>
                <Text style={[styles.entryDetail, !e.ok && { color: colors.red700 }]}>{e.detail}</Text>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  roomCard: { padding: 16, gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moveInto: { fontSize: 12, color: colors.slate500, marginTop: 4 },
  roomName: { fontSize: 22, fontWeight: '800', color: colors.slate900 },
  roomPath: { fontSize: 13, color: colors.slate500, marginBottom: 4 },
  warnBox: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: colors.amber50,
    borderWidth: 1,
    borderColor: colors.amber300,
    borderRadius: radius.lg,
  },
  warnText: { flex: 1, fontSize: 13, color: colors.amber900 },
  stepHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate100,
  },
  stepTitle: { fontSize: 15, fontWeight: '700', color: colors.slate800 },
  count: { fontSize: 13, fontWeight: '700', color: colors.teal700 },
  typeArea: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  entry: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  entryTitle: { fontSize: 14, fontWeight: '700', color: colors.slate900 },
  entryDetail: { fontSize: 13, color: colors.slate600, marginTop: 2 },
});
