import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';
import EvacuationTracker from '@/features/evacuation/EvacuationTracker';
import { Screen } from '@/components/ui/Screen';

// Port of the PWA "evacuation-orders" tab (App.jsx, Sarawak_Refactoring): the Evacuation
// Tracker on its own page. The menu shows it to every school role while an evacuation is active.
export default function EvacuationScreen() {
  const { schoolId, role, staff } = useAuth();
  if (!schoolId) return <Redirect href="/" />;
  return (
    <Screen>
      <EvacuationTracker schoolId={schoolId} role={role} staffName={staff?.full_name} showWhenEmpty />
    </Screen>
  );
}
