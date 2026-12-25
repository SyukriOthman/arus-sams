import { Image, Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { DrawerContentScrollView, type DrawerContentComponentProps } from 'expo-router/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import PulsingView from '@/components/ui/PulsingView';
import type { Role } from '@/types/database';
import { brandGradient, colors, radius } from '@/theme/colors';
import { roleLabel } from '@/lib/format';

type NavItem = {
  route: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  roles: Role[];
  requiresActiveEmergency?: boolean;
  /** Roles that only see the item while an evacuation is active. */
  emergencyOnlyRoles?: Role[];
};

// Mobile subset of the PWA Sidebar NAV_ITEMS (Sarawak_Refactoring), in the same order.
// Asset Registration, Location Manager, Manage School Staff and the Ministry Portal stay on
// the web dashboard (report Section 4.3).
export const NAV_ITEMS: NavItem[] = [
  {
    route: 'evacuation',
    label: 'Evacuation Tasks',
    icon: 'warning-outline',
    roles: ['headmaster', 'asset_teacher', 'standard_teacher'],
    requiresActiveEmergency: true,
  },
  // New in the mobile app: scan a room, then the assets moved into it. Standard Teachers may only
  // move assets during a flood.
  {
    route: 'move',
    label: 'Move Assets',
    icon: 'swap-horizontal-outline',
    roles: ['headmaster', 'asset_teacher', 'standard_teacher'],
    emergencyOnlyRoles: ['standard_teacher'],
  },
  // New in the mobile app: scan the Home Room, then the assets brought back after a flood.
  { route: 'return', label: 'Return Assets', icon: 'return-up-back-outline', roles: ['headmaster', 'asset_teacher'] },
  { route: 'assets', label: 'Master Asset List', icon: 'archive-outline', roles: ['headmaster', 'asset_teacher', 'standard_teacher'] },
  { route: 'audit', label: 'QR Audit Input', icon: 'qr-code-outline', roles: ['headmaster', 'asset_teacher'] },
  { route: 'school', label: 'School Profile', icon: 'business-outline', roles: ['headmaster', 'asset_teacher', 'standard_teacher'] },
];

// Port of PWA components/Sidebar.jsx (Sarawak_Refactoring): navy panel, glowing brand dot,
// profile button, role-filtered links, red pulsing "Evacuation Tasks · LIVE" link while an
// evacuation is active, Sign Out.
export default function DrawerContent({ hasActiveEmergency, ...props }: DrawerContentComponentProps & { hasActiveEmergency: boolean }) {
  const { staff, role, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const current = props.state.routes[props.state.index]?.name;
  const go = (route: string) => props.navigation.navigate(route);

  const visible = NAV_ITEMS.filter(
    (i) =>
      role &&
      i.roles.includes(role) &&
      (hasActiveEmergency || (!i.requiresActiveEmergency && !i.emergencyOnlyRoles?.includes(role))),
  );

  return (
    <View style={styles.container}>
      <DrawerContentScrollView {...props} contentContainerStyle={{ paddingTop: insets.top + 20 }} style={{ flex: 1 }}>
        <View style={styles.headerBlock}>
          <View style={styles.brandRow}>
            <View style={styles.brandLeft}>
              <View style={styles.brandDot} />
              <Text style={styles.brand} font="display">
                Arus-SAMS
              </Text>
            </View>
            <Pressable onPress={() => props.navigation.closeDrawer()} hitSlop={10} accessibilityLabel="Close navigation menu" style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.slate400} />
            </Pressable>
          </View>

          <Pressable
            onPress={() => go('profile')}
            style={[styles.profileBtn, current === 'profile' && styles.profileBtnActive]}
            accessibilityRole="button"
            accessibilityLabel="My profile"
          >
            {staff?.profile_pic ? (
              <Image source={{ uri: staff.profile_pic }} style={styles.avatar} />
            ) : (
              <LinearGradient colors={[colors.teal500, colors.emerald600]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarLetter}>{(staff?.full_name ?? 'U').charAt(0).toUpperCase()}</Text>
              </LinearGradient>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {staff?.full_name || 'System User'}
              </Text>
              <Badge label={roleLabel(role)} variant={role === 'superadmin' ? 'brand' : 'success'} />
            </View>
          </Pressable>
        </View>

        <View style={styles.nav}>
          {visible.map((item) => {
            const active = current === item.route;
            const emergency = !!item.requiresActiveEmergency;
            const iconColor = active ? colors.white : emergency ? colors.red400 : colors.slate400;
            const content = (
              <>
                <View style={styles.navLeft}>
                  {emergency ? (
                    <PulsingView>
                      <Ionicons name={item.icon} size={20} color={iconColor} />
                    </PulsingView>
                  ) : (
                    <Ionicons name={item.icon} size={20} color={iconColor} />
                  )}
                  <Text
                    style={[
                      styles.navText,
                      emergency && styles.navTextEmergency,
                      active && styles.navTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </View>
                {emergency ? (
                  <View style={styles.livePill}>
                    <Text style={styles.liveText}>LIVE</Text>
                  </View>
                ) : null}
              </>
            );
            return (
              <Pressable
                key={item.route}
                onPress={() => go(item.route)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.navItem,
                  emergency && !active && styles.navItemEmergency,
                  emergency && active && styles.navItemEmergencyActive,
                  !emergency && !active && pressed && styles.navItemPressed,
                ]}
              >
                {active && !emergency ? (
                  <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: radius.lg }]} />
                ) : null}
                {content}
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.webNote}>
          Asset registration, location setup and staff management are available on the web dashboard.
        </Text>
      </DrawerContentScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <Button title="Sign Out" icon="log-out-outline" variant="danger" onPress={signOut} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.slate900 },
  headerBlock: { paddingHorizontal: 20, paddingBottom: 24, borderBottomWidth: 1, borderBottomColor: colors.slate800 },
  brandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  brandLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.teal400,
    shadowColor: colors.teal400,
    shadowOpacity: 1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  brand: { fontSize: 24, fontWeight: '800', color: colors.teal400, letterSpacing: -0.4 },
  closeBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  profileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(51,65,85,0.8)',
    backgroundColor: 'rgba(30,41,59,0.4)',
  },
  profileBtnActive: { backgroundColor: colors.slate800, borderColor: 'rgba(20,184,166,0.8)' },
  avatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.slate500 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', borderColor: 'rgba(45,212,191,0.5)' },
  avatarLetter: { color: colors.white, fontWeight: '700', fontSize: 16 },
  name: { color: colors.white, fontWeight: '700', fontSize: 14, marginBottom: 4 },
  nav: { paddingHorizontal: 12, paddingTop: 20, gap: 6 },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: radius.lg,
    overflow: 'hidden',
    minHeight: 48,
  },
  navItemPressed: { backgroundColor: 'rgba(30,41,59,0.8)' },
  navItemEmergency: { backgroundColor: 'rgba(69,10,10,0.5)', borderWidth: 1, borderColor: 'rgba(153,27,27,0.5)' },
  navItemEmergencyActive: { backgroundColor: colors.red600 },
  navLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  navText: { color: colors.slate300, fontSize: 14, fontWeight: '500' },
  navTextEmergency: { color: colors.red300, fontWeight: '600' },
  navTextActive: { color: colors.white, fontWeight: '700' },
  livePill: {
    backgroundColor: colors.red600,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.4)',
  },
  liveText: { color: colors.white, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  webNote: { color: colors.slate500, fontSize: 12, paddingHorizontal: 28, paddingTop: 20, lineHeight: 17 },
  footer: { paddingHorizontal: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.slate800 },
});
