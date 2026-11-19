import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import ErrorBox, { SuccessBox } from '@/components/ui/ErrorBox';
import { colors } from '@/theme/colors';

// Port of PWA features/auth/ForgotPassword.jsx.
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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="key-outline" size={24} color={colors.teal600} />
          </View>
          <Text style={styles.title}>Reset Password</Text>
          <Text style={styles.subtitle}>Enter your official school email and we'll send you a secure recovery link.</Text>

          {status === 'success' ? (
            <View style={{ gap: 16 }}>
              <SuccessBox message="Recovery email sent! Please check your inbox." />
              <Button title="Back to Login" variant="secondary" onPress={goBack} />
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              {status === 'error' ? <ErrorBox message={errorMessage} /> : null}
              <Input
                label="Email Address"
                placeholder="teacher@school.edu.my"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
              />
              <Button
                title={status === 'loading' ? 'Sending...' : 'Send Recovery Link'}
                loading={status === 'loading'}
                onPress={handleRequestReset}
              />
              <Pressable onPress={goBack} style={styles.back} hitSlop={8}>
                <Text style={styles.backText}>Back to Login</Text>
              </Pressable>
            </View>
          )}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', padding: 16, backgroundColor: colors.slate50 },
  card: { padding: 24 },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.teal100,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 22, fontWeight: '800', color: colors.slate800, textAlign: 'center' },
  subtitle: { fontSize: 14, color: colors.slate500, textAlign: 'center', marginTop: 6, marginBottom: 20 },
  back: { alignItems: 'center', paddingVertical: 10 },
  backText: { fontSize: 14, fontWeight: '700', color: colors.slate500 },
});
