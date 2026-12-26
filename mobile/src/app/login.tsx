import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import { useAuth } from '@/features/auth/AuthProvider';
import AuthLayout, { authStyles } from '@/components/layout/AuthLayout';
import Input from '@/components/ui/Input';
import ErrorBox from '@/components/ui/ErrorBox';
import { brandGradient, brandGradientPressed, colors, radius } from '@/theme/colors';

// Port of PWA features/auth/Auth.jsx (Sarawak_Refactoring): AuthLayout card titled
// "Staff Access@Portal", email + password with icons and an eye toggle, the large
// gradient "Sign In to Portal" button and the support footer.
// Sign-in itself still goes through AuthProvider (real Supabase session, superadmin blocked).
export default function LoginScreen() {
  const { signIn } = useAuth();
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

  const footer = (
    <View style={{ gap: 10 }}>
      <Text style={styles.supportLabel}>NEED ASSISTANCE? SYSTEM SUPPORT</Text>
      <View style={styles.supportLinks}>
        <Pressable style={styles.supportLink} onPress={() => Linking.openURL('mailto:support@arus-sams.gov.my')} hitSlop={6}>
          <Ionicons name="mail-outline" size={16} color={colors.teal600} />
          <Text style={styles.supportText}>support@arus-sams.gov.my</Text>
        </Pressable>
        <Pressable style={styles.supportLink} onPress={() => Linking.openURL('tel:+6082000000')} hitSlop={6}>
          <Ionicons name="call-outline" size={16} color={colors.teal600} />
          <Text style={styles.supportText}>+60 82-000 000</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <AuthLayout
      icon="shield-checkmark-outline"
      title={
        <Text style={authStyles.cardTitle} font="display">
          Staff Access<Text style={{ color: colors.teal600, fontWeight: '700' }} font="display">@</Text>Portal
        </Text>
      }
      subtitle={
        <Text style={authStyles.cardSubtitle}>
          Please sign in using your <Text style={styles.strong}>registered school email</Text>
        </Text>
      }
      footer={footer}
    >
      <View style={{ gap: 16 }}>
        {error ? <ErrorBox message={error} /> : null}

        <Input
          label="Institutional Email"
          icon="mail-outline"
          placeholder="teacher@school.edu.my"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
        />

        <View>
          <View style={styles.passwordRow}>
            <Text style={styles.fieldLabel}>ACCESS PASSWORD</Text>
            <Pressable onPress={() => router.push('/forgot-password')} hitSlop={10}>
              <Text style={styles.link}>Forgot Password?</Text>
            </Pressable>
          </View>
          <Input
            icon="lock-closed-outline"
            placeholder="••••••••"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoComplete="password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={handleLogin}
            rightElement={
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eye}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.slate400} />
              </Pressable>
            }
          />
        </View>

        <Pressable
          onPress={handleLogin}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Sign In to Portal"
          style={({ pressed }) => [styles.signIn, loading && { opacity: 0.6 }, pressed && { transform: [{ translateY: 1 }] }]}
        >
          {({ pressed }) => (
            <LinearGradient
              colors={pressed ? brandGradientPressed : brandGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.signInInner}
            >
              <View style={styles.signInIcon}>
                <Ionicons name="lock-closed-outline" size={20} color={colors.white} />
              </View>
              <Text style={styles.signInText}>{loading ? 'Authenticating...' : 'Sign In to Portal'}</Text>
              <Ionicons name="arrow-forward" size={20} color="rgba(255,255,255,0.85)" />
            </LinearGradient>
          )}
        </Pressable>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  strong: { color: colors.teal700, fontWeight: '600' },
  passwordRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.slate600, letterSpacing: 0.8 },
  link: { fontSize: 12, fontWeight: '700', color: colors.teal600 },
  eye: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  signIn: {
    marginTop: 8,
    borderRadius: radius.xl,
    shadowColor: colors.teal600,
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  signInInner: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.xl },
  signInIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInText: { flex: 1, color: colors.white, fontSize: 16, fontWeight: '600', letterSpacing: 0.3 },
  supportLabel: { fontSize: 11, fontWeight: '700', color: colors.slate400, letterSpacing: 0.8, textAlign: 'center' },
  supportLinks: { alignItems: 'center', gap: 8 },
  supportLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  supportText: { fontSize: 13, fontWeight: '500', color: colors.slate600 },
});
