import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { generateEvacuationPlan } from '@/features/evacuation/api';
import { fetchSchoolTelemetry, requestForceSync, type StationReading } from './api';

/**
 * Port of PWA features/telemetry/useFloodDashboard.js (Sarawak_Refactoring): telemetry
 * loading, Force Sync and the "Confirm Evacuation" plan generation.
 */
export function useFloodDashboard(schoolId: string, refreshKey = 0) {
  const [telemetry, setTelemetry] = useState<StationReading[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      setTelemetry(await fetchSchoolTelemetry(schoolId));
    } catch (e) {
      console.error('Error fetching telemetry:', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData, refreshKey]);

  const handleForceSync = async () => {
    setIsSyncing(true);
    try {
      await requestForceSync(schoolId);
      await fetchDashboardData();
    } catch (e) {
      Alert.alert('Force Sync failed', (e as Error).message);
    } finally {
      setIsSyncing(false);
    }
  };

  const runGeneratePlan = async () => {
    setIsGeneratingPlan(true);
    try {
      await generateEvacuationPlan(schoolId);
      Alert.alert('Evacuation Plan generated', 'Evacuation Plan generated successfully! Ground staff can now view their tasks.');
    } catch (e) {
      Alert.alert('Failed to generate plan', (e as Error).message);
    } finally {
      setIsGeneratingPlan(false);
    }
  };

  const handleGenerateEvacuationPlan = () => {
    Alert.alert(
      'CRITICAL ACTION',
      'Are you sure you want to trigger the flood evacuation plan? This will immediately notify teachers and assign assets to safe rooms.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Confirm Evacuation', style: 'destructive', onPress: runGeneratePlan },
      ],
    );
  };

  return { telemetry, loading, isSyncing, isGeneratingPlan, handleForceSync, handleGenerateEvacuationPlan };
}
