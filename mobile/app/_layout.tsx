import {
  Quicksand_500Medium,
  Quicksand_600SemiBold,
  Quicksand_700Bold,
  useFonts,
} from '@expo-google-fonts/quicksand';
import { QueryClientProvider } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createQueryClient } from '../src/api/queryClient';
import { areaFor } from '../src/auth/access';
import { AuthProvider, useAuthController, useAuthState } from '../src/auth/AuthProvider';
import { describeError } from '../src/api/errors';
import { ErrorState, Logo, LoadingIndicator, ScreenContainer, ToastProvider } from '../src/components';
import { linkRoute } from '../src/features/links/deepLinks';
import { useAppLifecycle } from '../src/hooks/useAppLifecycle';
import { colors } from '../src/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const [fontsLoaded, fontError] = useFonts({ Quicksand_500Medium, Quicksand_600SemiBold, Quicksand_700Bold });

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <StatusBar style="dark" />
            <Gate />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/** Route guards: each area is reachable only in the matching auth state. */
function Gate() {
  useAppLifecycle();
  const state = useAuthState();
  const controller = useAuthController();
  const area = areaFor(state);
  const router = useRouter();
  const url = Linking.useURL();
  const pending = useRef<string | null>(null);

  // A link opened while signed out (or before the session is restored) is kept in memory and opened
  // right after sign-in. Signed-in links are routed by Expo Router directly.
  useEffect(() => {
    const route = linkRoute(url);
    if (route && area !== 'app') pending.current = route;
  }, [url, area]);
  useEffect(() => {
    if (area !== 'app' || !pending.current) return;
    const route = pending.current;
    pending.current = null;
    const timer = setTimeout(() => router.push(route as never), 0);
    return () => clearTimeout(timer);
  }, [area, router]);

  if (area === 'loading') {
    return (
      <ScreenContainer scroll={false} centered>
        <Logo size={96} />
        <LoadingIndicator label="Restoring your session…" />
      </ScreenContainer>
    );
  }

  if (area === 'unreachable') {
    return (
      <ScreenContainer centered>
        <ErrorState
          title="Can't reach Queezo"
          message={`${state.status === 'unreachable' ? describeError(state.error) : ''} You're still signed in. Nothing was cleared.`.trim()}
          onRetry={() => void controller.retry()}
        />
      </ScreenContainer>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={area === 'auth'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={area === 'app'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}
