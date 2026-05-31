import { ClerkLoaded, ClerkProvider } from '@clerk/clerk-expo';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useStore } from '@/stores/useStore';
import { CLERK_PUBLISHABLE_KEY, tokenCache } from '@/lib/auth';
import { useSync } from '@/lib/sync';
import { colors } from '@/theme/colors';

// Inner component so useSync can use Clerk hooks (it must be inside ClerkProvider).
function AppShell() {
  const rolloverIfNeeded = useStore((s) => s.rolloverIfNeeded);

  // Hydrate from Supabase on sign-in + push local changes back up.
  useSync();

  // On boot: if the budget period has expired, roll it forward.
  useEffect(() => {
    rolloverIfNeeded();
  }, [rolloverIfNeeded]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
      <ClerkLoaded>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
          <SafeAreaProvider>
            <StatusBar style="light" />
            <AppShell />
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </ClerkLoaded>
    </ClerkProvider>
  );
}
