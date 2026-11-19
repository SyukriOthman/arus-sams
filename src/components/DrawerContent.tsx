import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DrawerContentScrollView, type DrawerContentComponentProps } from 'expo-router/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import type { Role } from '@/types/database';
import { colors, radius } from '@/theme/colors';
import { roleLabel } from '@/lib/format';

type NavItem = { route: string; label: string; icon: keyof typeof Ionicons.glyphMap; roles: Role[] };

// Mobile subset of the PWA Sidebar NAV_ITEMS. Asset Registration, Location Manager,
// Manage School Staff and the Ministry Portal stay on the web dashboard (report Section 4.3).
export const NAV_ITEMS: NavItem[] = [
  { route: 'assets', label: 'Master Asset List', icon: 'archive-outline', roles: ['headmaster', 'asset_teacher', 'standard_teacher'] },
  { route: 'audit', label: 'QR Audit Input', icon: 'qr-code-outline', roles: ['headmaster', 'asset_teacher'] },
  { route: 'school', label: 'School Profile', icon: 'business-outline', roles: ['headmaster', 'asset_teacher', 'standard_teacher'] },
];

// Port of PWA components/Sidebar.jsx: navy panel, profile button, role-filtered links, Sign Out.
export default function DrawerContent(props: DrawerContentComponentProps) {
  const { staff, role, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const current = props.state.routes[props.state.index]?.name;
  const go = (route: string) => props.navigation.navigate(route);

  return (
    <View style={styles.container}>
      <DrawerContentScrollView {...props} contentContainerStyle={{ paddingTop: insets.top + 16 }} style={{ flex: 1 }}>
        <View style={styles.headerBlock}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>Arus-SAMS</Text>
            <Pressable onPress={() => props.navigation.closeDrawer()} hitSlop={10} accessibilityLabel="Close menu">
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
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarLetter}>{(staff?.full_name ?? 'U').charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {staff?.full_name}
              </Text>
              <Badge label={roleLabel(role)} variant="success" />
            </View>
          </Pressable>
        </View>

        <View style={styles.nav}>
          {NAV_ITEMS.filter((i) => role && i.roles.includes(role)).map((item) => {
            const active = current === item.route;
            return (
              <Pressable
                key={item.route}
                onPress={() => go(item.route)}
                style={({ pressed }) => [styles.navItem, active ? styles.navItemActive : pressed && styles.navItemPressed]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Ionicons name={item.icon} size={20} color={active ? colors.white : colors.slate300} />
                <Text style={[styles.navText, active && styles.navTextActive]}>{item.label}</Text>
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
  headerBlock: { paddingHorizontal: 20, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: colors.slate800 },
  brandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  brand: { fontSize: 24, fontWeight: '800', color: colors.teal400 },
  profileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.slate700,
    backgroundColor: 'rgba(30,41,59,0.4)',
  },
  profileBtnActive: { backgroundColor: colors.slate800, borderColor: colors.teal500 },
  avatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.slate500 },
  avatarFallback: { backgroundColor: colors.teal600, alignItems: 'center', justifyContent: 'center', borderColor: colors.teal500 },
  avatarLetter: { color: colors.white, fontWeight: '800', fontSize: 16 },
  name: { color: colors.white, fontWeight: '700', fontSize: 14, marginBottom: 4 },
  nav: { paddingHorizontal: 12, paddingTop: 16, gap: 4 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13, borderRadius: radius.sm },
  navItemActive: { backgroundColor: colors.teal600 },
  navItemPressed: { backgroundColor: colors.slate800 },
  navText: { color: colors.slate300, fontSize: 15 },
  navTextActive: { color: colors.white, fontWeight: '600' },
  webNote: { color: colors.slate500, fontSize: 12, paddingHorizontal: 26, paddingTop: 20, lineHeight: 17 },
  footer: { paddingHorizontal: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.slate800 },
});
