import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/AuthProvider';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import ErrorBox from '@/components/ui/ErrorBox';
import { colors } from '@/theme/colors';

// Port of PWA features/auth/Auth.jsx. The desktop split layout (brand left, form right)
// is stacked vertically on mobile, the same way the PWA renders below the md breakpoint.
export default function LoginScreen() {
  const { signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    setError(null);
    const err = await signIn(email, password);
    setLoading(false);
    if (err) setError(err);
    // On success the root layout's protected-route guard switches to the app automatically.
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.slate50 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        {/* Brand and objectives (left panel in the PWA) */}
        <View style={[styles.brandPanel, { paddingTop: insets.top + 32 }]}>
          <Text style={styles.brandTitle}>Arus-SAMS</Text>
          <Text style={styles.brandSubtitle}>School Asset Management & Flood Mitigation System</Text>

          <View style={styles.objective}>
            <Ionicons name="shield-checkmark-outline" size={28} color={colors.teal500} />
            <View style={{ flex: 1 }}>
              <Text style={styles.objectiveTitle}>Project Objective</Text>
              <Text style={styles.objectiveText}>
                To centralize asset tracking and provide real-time hydrological flood alerts for educational facilities.
              </Text>
            </View>
          </View>
          <View style={styles.objective}>
            <Ionicons name="information-circle-outline" size={28} color={colors.teal500} />
            <View style={{ flex: 1 }}>
              <Text style={styles.objectiveTitle}>System Reliability</Text>
              <Text style={styles.objectiveText}>
                Powered by iHYDRO live telemetry data, ensuring school assets are protected by proactive intelligence.
              </Text>
            </View>
          </View>
        </View>

        {/* Login form (right panel in the PWA) */}
        <View style={styles.formPanel}>
          <Text style={styles.formTitle}>Staff Access Portal</Text>
          <Text style={styles.formSubtitle}>Please sign in to continue</Text>

          {error ? <ErrorBox message={error} /> : null}

          <View>
            <Text style={styles.fieldLabel}>INSTITUTIONAL EMAIL</Text>
            <Input
              placeholder="teacher@school.edu.my"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="next"
            />
          </View>

          <View>
            <View style={styles.passwordRow}>
              <Text style={styles.fieldLabel}>ACCESS PASSWORD</Text>
              <Pressable onPress={() => router.push('/forgot-password')} hitSlop={10}>
                <Text style={styles.link}>Forgot Password?</Text>
              </Pressable>
            </View>
            <View>
              <Input
                placeholder="••••••••"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={handleLogin}
                style={{ paddingRight: 64 }}
              />
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                style={styles.showToggle}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Text style={styles.showToggleText}>{showPassword ? 'HIDE' : 'SHOW'}</Text>
              </Pressable>
            </View>
          </View>

          <Button title={loading ? 'Authenticating...' : 'Secure Login'} onPress={handleLogin} loading={loading} />

          {/* Footer contact */}
          <View style={styles.footer}>
            <Text style={styles.footerLabel}>SYSTEM SUPPORT</Text>
            <View style={styles.footerRow}>
              <Ionicons name="mail-outline" size={16} color={colors.slate600} />
              <Text style={styles.footerText}>support@arus-sams.gov.my</Text>
            </View>
            <View style={styles.footerRow}>
              <Ionicons name="call-outline" size={16} color={colors.slate600} />
              <Text style={styles.footerText}>+60 82-000 000</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  brandPanel: { backgroundColor: colors.slate900, paddingHorizontal: 28, paddingBottom: 32, gap: 20 },
  brandTitle: { fontSize: 34, fontWeight: '900', color: colors.white },
  brandSubtitle: { fontSize: 14, fontWeight: '500', color: colors.slate400, marginTop: -12 },
  objective: { flexDirection: 'row', gap: 14 },
  objectiveTitle: { fontWeight: '700', color: colors.white, fontSize: 15 },
  objectiveText: { fontSize: 13, color: colors.slate400, marginTop: 2, lineHeight: 19 },
  formPanel: { flex: 1, padding: 28, gap: 18, backgroundColor: colors.slate50 },
  formTitle: { fontSize: 22, fontWeight: '800', color: colors.slate800, textAlign: 'center' },
  formSubtitle: { fontSize: 14, color: colors.slate500, textAlign: 'center', marginTop: -12 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.slate500, marginBottom: 8, letterSpacing: 0.5 },
  passwordRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  link: { fontSize: 12, fontWeight: '700', color: colors.teal600 },
  showToggle: { position: 'absolute', right: 0, top: 0, bottom: 0, paddingHorizontal: 14, justifyContent: 'center' },
  showToggleText: { fontSize: 12, fontWeight: '700', color: colors.slate400 },
  footer: { borderTopWidth: 1, borderTopColor: colors.slate200, paddingTop: 20, marginTop: 8, gap: 8 },
  footerLabel: { fontSize: 12, fontWeight: '700', color: colors.slate400 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footerText: { fontSize: 14, color: colors.slate600 },
});
