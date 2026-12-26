import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Badge from '@/components/ui/Badge';
import { PageHeader, Screen } from '@/components/ui/Screen';
import { emitEvacuationGenerated } from '@/features/evacuation/api';
import { askProtectInPlace } from '@/features/evacuation/askProtectInPlace';
import { colors, radius } from '@/theme/colors';
import { moveScannedAsset, startMoveSession, type MoveActor, type MoveSession } from './api';
import { spaceText, type RoomSpace } from './capacity';
import { RoomCard, ScanCard, ScanEntries, useRoomScan } from './RoomScan';

/** Batch move: carry the assets to the room, scan the room QR once, then scan each asset. */
export default function MoveAssets({ actor }: { actor: MoveActor }) {
  const [space, setSpace] = useState<RoomSpace | null>(null);
  const scan = useRoomScan<MoveSession>({
    startSession: async (code) => {
      const started = await startMoveSession(code, actor);
      setSpace(started.space);
      return started;
    },
    scanAsset: async (code, current) => {
      const result = await moveScannedAsset(code, current, actor, askProtectInPlace);
      setSpace(result.space);
      return result;
    },
    onSaved: (session) => {
      if (session.mode === 'flood') emitEvacuationGenerated();
    },
  });
  const { session } = scan;
  const flood = session?.mode === 'flood';

  return (
    <Screen>
      <PageHeader title="Move Assets" subtitle="Bring the assets to the new room. Scan the room once, then scan each asset." />

      <RoomCard
        scan={scan}
        label="Moving into"
        style={flood && { borderColor: colors.red300 }}
        badges={
          <>
            <Badge label={flood ? 'Flood move · temporary' : 'Normal move · permanent'} variant={flood ? 'danger' : 'brand'} />
            {session?.room.isSafeZone ? <Badge label="Safe Zone" variant="success" icon="shield-checkmark-outline" /> : null}
          </>
        }
      >
        {/* A room shows only one of these: the space is only read for a Safe Zone. */}
        {flood && !session.room.isSafeZone ? (
          <WarnBox text="This room is not a flood safe zone. Use a safe zone if you can. If you continue, assets are recorded here." />
        ) : null}
        {space ? <Text style={styles.space}>{spaceText(space)}</Text> : null}
        {space?.state === 'full' ? (
          <WarnBox text="This Safe Zone is full. Use another one if you can. You can still scan assets here." />
        ) : null}
      </RoomCard>

      <ScanCard scan={scan} doneWord="moved" submitTitle="Move Asset" />
      <ScanEntries scan={scan} okLabel="Moved" failLabel="Not moved" />
    </Screen>
  );
}

function WarnBox({ text }: { text: string }) {
  return (
    <View style={styles.warnBox} accessibilityRole="alert">
      <Ionicons name="warning-outline" size={18} color={colors.amber800} />
      <Text style={styles.warnText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  warnBox: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: colors.amber50,
    borderWidth: 1,
    borderColor: colors.amber300,
    borderRadius: radius.lg,
  },
  space: { fontSize: 13, fontWeight: '600', color: colors.slate700 },
  warnText: { flex: 1, fontSize: 13, color: colors.amber900 },
});
