import { ReactNode, useEffect, useRef } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '@/components/ui/AppText';
import AccentBar from '@/components/ui/AccentBar';
import { brandGradient, colors, radius } from '@/theme/colors';

// One slow drifting glow or floating ring (PWA index.css driftGlow / floatOrb keyframes).
function Drift({ style, distance, duration, delay = 0 }: { style: object; distance: number; duration: number; delay?: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(t, { toValue: 1, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t, duration, delay]);
  const translate = t.interpolate({ inputRange: [0, 1], outputRange: [0, distance] });
  return (
    <Animated.View
      pointerEvents="none"
      style={[style, { transform: [{ translateX: translate }, { translateY: Animated.multiply(translate, -1) }] }]}
    />
  );
}

// Port of PWA components/layout/AuthLayout.jsx (Sarawak_Refactoring): light teal backdrop with
// drifting glows, "Arus-SAMS / Asset & Flood Mitigation" hero, school badge, frosted card with
// the tri-tone accent bar, partner strip, card header, body, optional footer and tagline.
export default function AuthLayout({
  icon = 'shield-checkmark-outline',
  title,
  subtitle,
  children,
  footer,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="dark" />
      <LinearGradient
        colors={['rgba(240,253,250,0.96)', 'rgba(236,253,245,0.9)', 'rgba(224,242,254,0.94)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Drift style={[styles.glow, { top: -110, left: -100, width: 360, height: 360, backgroundColor: colors.teal500, opacity: 0.12 }]} distance={28} duration={14000} />
        <Drift style={[styles.glow, { bottom: -90, right: -80, width: 320, height: 320, backgroundColor: colors.emerald500, opacity: 0.1 }]} distance={28} duration={11000} delay={1500} />
        <Drift style={[styles.glow, { top: '45%', left: '55%', width: 240, height: 240, backgroundColor: colors.cyan500, opacity: 0.08 }]} distance={24} duration={16000} delay={3000} />
        <Drift style={[styles.ring, { top: '12%', left: '6%', width: 150, height: 150, borderColor: 'rgba(13,148,136,0.15)' }]} distance={-22} duration={11000} />
        <Drift style={[styles.ring, { top: '72%', left: '74%', width: 100, height: 100, borderColor: 'rgba(5,150,105,0.15)' }]} distance={-20} duration={9000} delay={2000} />
        <Drift style={[styles.ring, { top: '36%', left: '84%', width: 60, height: 60, borderColor: 'rgba(20,184,166,0.2)' }]} distance={-18} duration={12500} delay={4000} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]}
      >
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>Arus-SAMS</Text>
          <Text style={styles.heroSub} font="display">
            Asset & Flood Mitigation
          </Text>
          <View style={styles.schoolBadge}>
            <View style={styles.schoolIcon}>
              <Ionicons name="school-outline" size={20} color={colors.teal700} />
            </View>
            <View>
              <Text style={styles.schoolName}>SK RANTAU PANJANG, KUCHING</Text>
              <Text style={styles.schoolSub}>In collaboration with Arus-SAMS System</Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <AccentBar style={{ marginBottom: 20 }} />
          <View style={styles.cardInner}>
            <View style={styles.partners}>
              <View style={styles.partner}>
                <Ionicons name="shield-checkmark-outline" size={22} color={colors.teal600} />
                <Text style={styles.partnerBrand} font="display">
                  Arus-SAMS
                </Text>
              </View>
              <View style={styles.partnerDivider} />
              <View style={styles.partner}>
                <Ionicons name="school-outline" size={20} color={colors.emerald700} />
                <Text style={styles.partnerSchool}>SK Rantau Panjang</Text>
              </View>
            </View>

            <View style={styles.cardHeader}>
              <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cardIcon}>
                <Ionicons name={icon} size={24} color={colors.white} />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                {typeof title === 'string' ? (
                  <Text style={styles.cardTitle} font="display">
                    {title}
                  </Text>
                ) : (
                  title
                )}
                {subtitle ? (typeof subtitle === 'string' ? <Text style={styles.cardSubtitle}>{subtitle}</Text> : subtitle) : null}
              </View>
            </View>

            {children}

            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </View>

        <Text style={styles.tagline}>SK Rantau Panjang, Kuching • Arus-SAMS Initiative</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export const authStyles = StyleSheet.create({
  cardTitle: { fontSize: 20, fontWeight: '700', color: colors.slate900, lineHeight: 26 },
  cardSubtitle: { fontSize: 13, color: colors.slate600, marginTop: 2, lineHeight: 18 },
});

const styles = StyleSheet.create({
  glow: { position: 'absolute', borderRadius: 999 },
  ring: { position: 'absolute', borderRadius: 999, borderWidth: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, gap: 24, alignItems: 'center' },
  hero: { alignItems: 'center', gap: 10, width: '100%', maxWidth: 450 },
  heroTitle: { fontSize: 36, fontWeight: '800', color: colors.slate900, letterSpacing: -0.5, textAlign: 'center' },
  heroSub: { fontSize: 20, fontWeight: '300', fontStyle: 'italic', color: colors.teal600, marginTop: -8, textAlign: 'center' },
  schoolBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
    backgroundColor: 'rgba(255,255,255,0.8)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(19,78,74,0.1)',
  },
  schoolIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(13,148,136,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(13,148,136,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  schoolName: { fontSize: 12, fontWeight: '700', color: colors.slate800, letterSpacing: 0.6 },
  schoolSub: { fontSize: 11, fontWeight: '500', color: colors.slate500 },
  card: {
    width: '100%',
    maxWidth: 450,
    borderRadius: radius.xxl,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(15,118,110,0.14)',
    overflow: 'hidden',
    shadowColor: colors.teal600,
    shadowOpacity: 0.16,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 24 },
    elevation: 6,
  },
  cardInner: { paddingHorizontal: 24, paddingBottom: 28 },
  partners: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(240,253,250,0.8)',
    borderWidth: 1,
    borderColor: 'rgba(13,148,136,0.15)',
    borderRadius: radius.xl,
    marginBottom: 20,
  },
  partner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partnerBrand: { fontSize: 12, fontWeight: '700', color: colors.teal900 },
  partnerSchool: { fontSize: 12, fontWeight: '700', color: colors.slate700 },
  partnerDivider: { width: 1, height: 20, backgroundColor: 'rgba(19,78,74,0.15)' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 24 },
  cardIcon: { width: 44, height: 44, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  cardTitle: authStyles.cardTitle,
  cardSubtitle: authStyles.cardSubtitle,
  footer: { marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: 'rgba(226,232,240,0.8)' },
  tagline: { textAlign: 'center', fontSize: 12, color: colors.slate500 },
});
