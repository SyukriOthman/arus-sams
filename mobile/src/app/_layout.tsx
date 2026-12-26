import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { colors } from '@/theme/colors';
import { FONT_ASSETS } from '@/theme/typography';

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { loading, staff } = useAuth();
  const signedIn = !!staff;

  return (
    <View style={{ flex: 1 }}>
      {/* No screen before the fonts are ready: iOS keeps the text widths it measured with the
          fallback font, so the wider custom font would be cut off. */}
      {fontsReady ? (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" />
            <Stack.Screen name="forgot-password" />
          </Stack.Protected>
        </Stack>
      ) : null}

      {loading || !fontsReady ? (
        <View style={styles.splash}>
          {/* Plain RN Text: the custom fonts may not be loaded yet. */}
          <Text style={styles.brand}>Arus-SAMS</Text>
          <ActivityIndicator color={colors.teal400} style={{ marginTop: 16 }} />
        </View>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  // Sora + DM Sans, the fonts of the PWA Sarawak_Refactoring theme (index.css).
  // If loading fails the app still starts with the system font.
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style="light" />
          <RootNavigator fontsReady={fontsLoaded || !!fontError} />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splash: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.slate900,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { fontSize: 32, fontWeight: '900', color: colors.teal400 },
});
