import { StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import Card from '@/components/ui/Card';
import { LoadingText } from '@/components/ui/Screen';
import EvacuationTracker from '@/features/evacuation/EvacuationTracker';
import { canCommandEvacuation } from '@/features/auth/roles';
import type { Role } from '@/types/database';
import { colors } from '@/theme/colors';
import DashboardHeader from './DashboardHeader';
import TelemetryCard from './TelemetryCard';
import { useFloodDashboard } from './useFloodDashboard';

// Port of PWA features/telemetry/SchoolFloodDashboard.jsx (Sarawak_Refactoring):
// header (Confirm Evacuation / Force Sync), one card per mapped station, then the
// Live Evacuation Task Board (shown only when the school has evacuation orders).
export default function FloodDashboard({
  schoolId,
  role,
  staffName,
  refreshKey,
}: {
  schoolId: string;
  role: Role | null;
  staffName?: string | null;
  refreshKey?: number;
}) {
  const { telemetry, loading, isSyncing, isGeneratingPlan, handleForceSync, handleGenerateEvacuationPlan } = useFloodDashboard(
    schoolId,
    refreshKey,
  );

  if (loading && !isSyncing) return <LoadingText text="Loading live iHYDRO telemetry..." />;

  if (telemetry.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>No telemetry stations are currently mapped to this school.</Text>
        <Text style={styles.emptyText}>Update the school's coordinates on the web dashboard to assign stations.</Text>
      </Card>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <DashboardHeader
        canCommand={canCommandEvacuation(role)}
        loading={loading}
        isSyncing={isSyncing}
        isGeneratingPlan={isGeneratingPlan}
        onGeneratePlan={handleGenerateEvacuationPlan}
        onForceSync={handleForceSync}
      />
      {telemetry.map((node) => (
        <TelemetryCard key={node.stationId} node={node} />
      ))}
      {/* FIX vs PWA: pass the signed-in name so claimed tasks show who moved them
          (the PWA's School Profile board records every claim as "Staff Member"). */}
      <View style={{ marginTop: 18 }}>
        <EvacuationTracker schoolId={schoolId} role={role} staffName={staffName} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyCard: { padding: 24, backgroundColor: colors.slate50, borderStyle: 'dashed', alignItems: 'center' },
  emptyTitle: { fontWeight: '700', color: colors.slate600, textAlign: 'center', marginBottom: 4 },
  emptyText: { fontSize: 13, color: colors.slate500, textAlign: 'center' },
});
