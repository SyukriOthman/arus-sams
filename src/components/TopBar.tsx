import { Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '@/theme/colors';

// Port of PWA components/TopMobileBar.jsx (Sarawak_Refactoring): navy header, hamburger
// button, glowing teal dot and the Arus-SAMS wordmark. The PWA removed the red flood
// AlertBanner in this branch; the "Evacuation Tasks · LIVE" menu item replaces it.
export default function TopBar({ onMenu }: { onMenu: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <Pressable onPress={onMenu} hitSlop={8} accessibilityRole="button" accessibilityLabel="Open navigation menu" style={styles.menuBtn}>
        <Ionicons name="menu" size={26} color={colors.slate300} />
      </Pressable>
      <View style={styles.brandRow}>
        <View style={styles.dot} />
        <Text style={styles.brand} font="display">
          Arus-SAMS
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: colors.slate900,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate800,
    shadowColor: colors.black,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  menuBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.teal400,
    shadowColor: colors.teal400,
    shadowOpacity: 1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  brand: { color: colors.teal400, fontWeight: '800', fontSize: 18, letterSpacing: -0.3 },
});
