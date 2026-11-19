import { Redirect } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { homeRouteFor } from '@/features/auth/roles';

// Same landing screen per role as the PWA: Headmaster and Asset Teacher open the
// Master Asset List, Standard Teacher opens the School Profile.
export default function Index() {
  const { role } = useAuth();
  return <Redirect href={homeRouteFor(role)} />;
}
