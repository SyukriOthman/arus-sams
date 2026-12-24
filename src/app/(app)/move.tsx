import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';
import MoveAssets from '@/features/move/MoveAssets';

// Move Assets: scan the destination room, then every asset placed in it.
export default function MoveScreen() {
  const { schoolId, staff, role } = useAuth();
  if (!schoolId || !staff || !role) return <Redirect href="/" />;
  return <MoveAssets actor={{ id: staff.id, name: staff.full_name?.trim() || 'Staff Member', role, schoolId }} />;
}
