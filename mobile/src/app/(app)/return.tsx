import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { canReturnAssets } from '@/features/auth/roles';
import ReturnAssets from '@/features/return/ReturnAssets';

// Return Assets: scan the Home Room, then every asset brought back to it.
export default function ReturnScreen() {
  const { schoolId, staff, role } = useAuth();
  if (!schoolId || !staff || !role || !canReturnAssets(role)) return <Redirect href="/" />;
  return <ReturnAssets actor={{ id: staff.id, name: staff.full_name?.trim() || 'Staff Member', role, schoolId }} />;
}
