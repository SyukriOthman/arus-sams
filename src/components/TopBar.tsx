import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AlertBanner from './AlertBanner';
import { colors } from '@/theme/colors';

// Port of PWA components/TopMobileBar.jsx (navy bar, ☰ button, teal brand),
// with the flood AlertBanner directly underneath so it shows on every screen.
export default function TopBar({
  onMenu,
  alertActive,
  alertStation,
}: {
  onMenu: () => void;
  alertActive: boolean;
  alertStation: string | null;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: colors.slate900 }}>
      <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={onMenu} hitSlop={12} accessibilityRole="button" accessibilityLabel="Open menu" style={styles.menuBtn}>
          <Ionicons name="menu" size={26} color={colors.white} />
        </Pressable>
        <Text style={styles.brand}>Arus-SAMS</Text>
      </View>
      <AlertBanner active={alertActive} stationName={alertStation} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 10 },
  menuBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  brand: { color: colors.teal400, fontWeight: '800', fontSize: 18 },
});
