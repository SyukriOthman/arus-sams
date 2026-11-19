import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Text from '@/components/ui/AppText';
import { supabase } from '@/lib/supabase';
import AuthLayout from '@/components/layout/AuthLayout';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import ErrorBox from '@/components/ui/ErrorBox';
import { colors, radius } from '@/theme/colors';

// Port of PWA features/auth/ForgotPassword.jsx (Sarawak_Refactoring).
// The recovery link opens the web dashboard's Update Password page (EXPO_PUBLIC_WEB_URL),
// because handling the link inside the app needs deep-link setup that the PWA never had.
export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const handleRequestReset = async () => {
    if (!email.trim()) {
      setErrorMessage('Enter your school email address.');
      setStatus('error');
      return;
    }
    setStatus('loading');
    setErrorMessage('');
    const webUrl = process.env.EXPO_PUBLIC_WEB_URL;
    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      webUrl ? { redirectTo: `${webUrl.replace(/\/$/, '')}/update-password` } : undefined,
    );
    if (error) {
      setErrorMessage(error.message);
      setStatus('error');
    } else {
      setStatus('success');
    }
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  return (
    <AuthLayout
      icon="key-outline"
      title="Reset Password"
      subtitle="Enter your official school email to receive a secure recovery link."
      footer={
        <Pressable onPress={goBack} style={styles.back} hitSlop={8} accessibilityRole="button">
          <Ionicons name="arrow-back" size={16} color={colors.slate600} />
          <Text style={styles.backText}>Back to Sign In</Text>
        </Pressable>
      }
    >
      {status === 'success' ? (
        <View style={styles.success}>
          <View style={styles.successIcon}>
            <Ionicons name="checkmark-circle-outline" size={24} color={colors.emerald600} />
          </View>
          <Text style={styles.successTitle}>Recovery Email Sent</Text>
          <Text style={styles.successText}>
            We have sent a password reset link to <Text style={{ fontWeight: '600' }}>{email.trim()}</Text>. Please check your
            inbox (and spam folder).
          </Text>
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          {status === 'error' ? <ErrorBox message={errorMessage} /> : null}
          <Input
            label="Institutional Email Address"
            icon="mail-outline"
            placeholder="teacher@school.edu.my"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={handleRequestReset}
          />
          <Button
            title={status === 'loading' ? 'Sending Recovery Link...' : 'Send Recovery Link'}
            loading={status === 'loading'}
            onPress={handleRequestReset}
            style={{ marginTop: 4 }}
          />
        </View>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 },
  backText: { fontSize: 14, fontWeight: '700', color: colors.slate600 },
  success: {
    backgroundColor: colors.emerald50,
    borderWidth: 1,
    borderColor: colors.emerald200,
    borderRadius: radius.xl,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  successIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.emerald100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: { fontSize: 16, fontWeight: '700', color: colors.emerald900 },
  successText: { fontSize: 13, color: colors.emerald800, textAlign: 'center', lineHeight: 19 },
});
