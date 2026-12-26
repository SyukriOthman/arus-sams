import { Drawer } from 'expo-router/drawer';
import DrawerContent from '@/components/DrawerContent';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/features/auth/AuthProvider';
import { useActiveEmergency } from '@/features/evacuation/useActiveEmergency';
import { colors } from '@/theme/colors';

// Signed-in shell. Replaces the PWA App.jsx layout (Sidebar + TopMobileBar) and its
// currentTab switch: each tab is now a route in this folder.
// PWA Sarawak_Refactoring removed the AlertBanner; the Evacuation Tasks menu item appears
// (red, "LIVE") while the school has an active evacuation.
export default function AppLayout() {
  const { schoolId } = useAuth();
  const hasActiveEmergency = useActiveEmergency(schoolId);

  return (
    <Drawer
      drawerContent={(props) => <DrawerContent {...props} hasActiveEmergency={hasActiveEmergency} />}
      screenOptions={{
        drawerType: 'front',
        drawerStyle: { width: 288, backgroundColor: colors.slate900 },
        overlayColor: 'rgba(15,23,42,0.6)',
        sceneStyle: { backgroundColor: colors.slate50 },
        header: ({ navigation }) => <TopBar onMenu={() => navigation.openDrawer()} />,
      }}
    >
      <Drawer.Screen name="index" options={{ title: 'Home' }} />
      <Drawer.Screen name="evacuation" options={{ title: 'Evacuation Tasks' }} />
      <Drawer.Screen name="move" options={{ title: 'Move Assets' }} />
      <Drawer.Screen name="return" options={{ title: 'Return Assets' }} />
      <Drawer.Screen name="assets" options={{ title: 'Master Asset List' }} />
      <Drawer.Screen name="audit" options={{ title: 'QR Audit Input' }} />
      <Drawer.Screen name="school" options={{ title: 'School Profile' }} />
      <Drawer.Screen name="profile" options={{ title: 'My Profile' }} />
    </Drawer>
  );
}
