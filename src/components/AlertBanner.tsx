import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { colors } from '@/theme/colors';

// Port of PWA components/AlertBanner.jsx (red pulsing banner).
// FIX vs PWA: shows the actual station name instead of a hard-coded "BATU KAWA", and fixes
// the "TELEMENTRY" typo.
export default function AlertBanner({ active, stationName }: { active: boolean; stationName: string | null }) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.6, duration: 900, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, opacity]);

  if (!active) return null;

  return (
    <Animated.View style={[styles.banner, { opacity }]} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <Text style={styles.text}>
        ⚠️ CRITICAL ALERT: LIVE iHYDRO TELEMETRY BREACH{stationName ? ` AT ${stationName.toUpperCase()}` : ''}.
        PRIORITIZED EVACUATION ROUTINE ENGAGED!
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.red600, paddingVertical: 10, paddingHorizontal: 12 },
  text: { color: colors.white, fontWeight: '800', fontSize: 12, textAlign: 'center', lineHeight: 17 },
});
