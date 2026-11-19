import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import Button from '@/components/ui/Button';
import { colors } from '@/theme/colors';

// Port of PWA features/telemetry/DashboardHeader.jsx (Sarawak_Refactoring):
// "Early Warning Telemetry" title, plus "Confirm Evacuation" and "Force Sync" for the
// Headmaster and Asset Teacher.
export default function DashboardHeader({
  canCommand,
  loading,
  isSyncing,
  isGeneratingPlan,
  onGeneratePlan,
  onForceSync,
}: {
  canCommand: boolean;
  loading: boolean;
  isSyncing: boolean;
  isGeneratingPlan: boolean;
  onGeneratePlan: () => void;
  onForceSync: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <Ionicons name="cellular-outline" size={22} color={colors.teal600} />
        <Text style={styles.title}>Early Warning Telemetry</Text>
      </View>
      {canCommand ? (
        <View style={styles.buttons}>
          <Button
            title={isGeneratingPlan ? 'Generating Plan...' : 'Confirm Evacuation'}
            icon="shield-outline"
            variant="danger"
            compact
            loading={isGeneratingPlan}
            disabled={loading}
            onPress={onGeneratePlan}
            style={{ flex: 1 }}
          />
          <Button
            title={isSyncing ? 'Syncing...' : 'Force Sync'}
            icon="refresh-outline"
            variant="secondary"
            compact
            loading={isSyncing}
            disabled={loading}
            onPress={onForceSync}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 20, fontWeight: '700', color: colors.slate800, flexShrink: 1 },
  buttons: { flexDirection: 'row', gap: 10 },
});
