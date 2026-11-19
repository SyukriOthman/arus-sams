import { Drawer } from 'expo-router/drawer';
import DrawerContent from '@/components/DrawerContent';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/features/auth/AuthProvider';
import { useFloodAlert } from '@/features/telemetry/useFloodAlert';
import { colors } from '@/theme/colors';

// Signed-in shell. Replaces the PWA App.jsx layout (Sidebar + TopMobileBar + AlertBanner)
// and its currentTab switch: each tab is now a route in this folder.
export default function AppLayout() {
  const { schoolId } = useAuth();
  const alert = useFloodAlert(schoolId);

  return (
    <Drawer
      drawerContent={(props) => <DrawerContent {...props} />}
      screenOptions={{
        drawerType: 'front',
        drawerStyle: { width: 300, backgroundColor: colors.slate900 },
        sceneStyle: { backgroundColor: colors.slate100 },
        header: ({ navigation }) => (
          <TopBar onMenu={() => navigation.openDrawer()} alertActive={alert.active} alertStation={alert.stationName} />
        ),
      }}
    >
      <Drawer.Screen name="index" options={{ title: 'Home' }} />
      <Drawer.Screen name="assets" options={{ title: 'Master Asset List' }} />
      <Drawer.Screen name="audit" options={{ title: 'QR Audit Input' }} />
      <Drawer.Screen name="school" options={{ title: 'School Profile' }} />
      <Drawer.Screen name="profile" options={{ title: 'My Profile' }} />
    </Drawer>
  );
}
