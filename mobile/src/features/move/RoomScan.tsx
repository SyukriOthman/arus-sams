import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorBox from '@/components/ui/ErrorBox';
import Input from '@/components/ui/Input';
import QrScanner from '@/features/audit/QrScanner';
import { colors } from '@/theme/colors';
import { MONO } from '@/theme/typography';
import type { ScannedRoom } from './api';

// Scan a room once, then several assets. Shared by Move Assets and Return Assets.

type ScanEntry = { key: number; ok: boolean; title: string; detail: string };
export type ScanResult = { assetName: string; qrId: string; note: string };

export const errorText = (e: unknown) =>
  (e as { message?: string })?.message || 'Something went wrong. Check your connection and try again.';

/** Every scan is saved immediately, so nothing is lost if the app closes halfway. */
export function useRoomScan<S extends ScannedRoom>({
  startSession,
  scanAsset,
  onSaved,
}: {
  startSession: (roomQr: string) => Promise<S>;
  scanAsset: (assetQr: string, session: S) => Promise<ScanResult>;
  onSaved?: (session: S) => void;
}) {
  const [session, setSession] = useState<S | null>(null);
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const nextKey = useRef(0);

  const addEntry = (entry: Omit<ScanEntry, 'key'>) => setEntries((prev) => [{ ...entry, key: nextKey.current++ }, ...prev]);

  /** True when the room or asset was accepted. */
  const handleCode = async (raw: string): Promise<boolean> => {
    const code = raw.trim().toUpperCase();
    if (!code || busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      if (!session) {
        setRoomError(null);
        setSession(await startSession(code));
      } else {
        const res = await scanAsset(code, session);
        addEntry({ ok: true, title: res.assetName, detail: `${res.qrId} · ${res.note}` });
        onSaved?.(session);
      }
      return true;
    } catch (e) {
      if (session) addEntry({ ok: false, title: code, detail: errorText(e) });
      else setRoomError(errorText(e));
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const changeRoom = () => {
    setSession(null);
    setEntries([]);
    setRoomError(null);
  };

  return { session, entries, busy, roomError, handleCode, changeRoom };
}

type RoomScan = Pick<ReturnType<typeof useRoomScan>, 'entries' | 'busy' | 'roomError' | 'handleCode' | 'changeRoom'> & {
  session: ScannedRoom | null;
};

/** The scanned room, with "Change Room". */
export function RoomCard({
  scan,
  label,
  badges,
  style,
  children,
}: {
  scan: RoomScan;
  label: string;
  badges?: ReactNode;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  if (!scan.session) return null;
  const { room } = scan.session;
  return (
    <Card style={[styles.roomCard, style]}>
      {badges ? <View style={styles.badges}>{badges}</View> : null}
      <Text style={styles.roomLabel}>{label}</Text>
      <Text style={styles.roomName}>{room.name}</Text>
      <Text style={styles.roomPath}>{room.path}</Text>
      {children}
      <Button title="Change Room" icon="swap-horizontal-outline" variant="secondary" compact disabled={scan.busy} onPress={scan.changeRoom} />
    </Card>
  );
}

/** Camera and typed ID for step 1 (room) and step 2 (assets). */
export function ScanCard({ scan, doneWord, submitTitle }: { scan: RoomScan; doneWord: string; submitTitle: string }) {
  const focused = useIsFocused();
  const [cameraOn, setCameraOn] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const { session, entries, busy, roomError } = scan;
  const latest = entries[0];

  useEffect(() => {
    if (!focused) setCameraOn(false);
  }, [focused]);

  // A room ID that was typed must not stay in the box when the step changes.
  useEffect(() => setTyped(''), [session]);

  const submit = async (code: string) => {
    if (await scan.handleCode(code)) setTyped('');
  };

  return (
    <Card>
      <View style={styles.stepHead}>
        <Text style={styles.stepTitle}>{session ? 'Step 2: Scan the assets' : 'Step 1: Scan the room'}</Text>
        {session ? (
          <Text style={styles.count}>
            {entries.filter((e) => e.ok).length} {doneWord}
          </Text>
        ) : null}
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
          onScanned={submit}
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
              onSubmitEditing={() => submit(typed)}
              style={{ fontFamily: MONO }}
            />
            <Button title={session ? submitTitle : 'Use Room'} compact loading={busy} disabled={!typed.trim()} onPress={() => submit(typed)} />
          </>
        ) : (
          <Button title="Label damaged? Type the ID" variant="ghost" compact onPress={() => setTyping(true)} />
        )}
        {roomError ? <ErrorBox message={roomError} /> : null}
      </View>
    </Card>
  );
}

/** Results of the scans in this room, newest first. */
export function ScanEntries({ scan, okLabel, failLabel }: { scan: RoomScan; okLabel: string; failLabel: string }) {
  if (!scan.entries.length) return null;
  return (
    <Card>
      <View style={styles.stepHead}>
        <Text style={styles.stepTitle}>Scanned here</Text>
      </View>
      {scan.entries.map((e) => (
        <View key={e.key} style={[styles.entry, !e.ok && { backgroundColor: colors.red50 }]}>
          <Ionicons
            name={e.ok ? 'checkmark-circle' : 'close-circle'}
            size={22}
            color={e.ok ? colors.emerald600 : colors.red600}
            accessibilityLabel={e.ok ? okLabel : failLabel}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.entryTitle}>{e.title}</Text>
            <Text style={[styles.entryDetail, !e.ok && { color: colors.red700 }]}>{e.detail}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  roomCard: { padding: 16, gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  roomLabel: { fontSize: 12, color: colors.slate500, marginTop: 4 },
  roomName: { fontSize: 22, fontWeight: '800', color: colors.slate900 },
  roomPath: { fontSize: 13, color: colors.slate500, marginBottom: 4 },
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
