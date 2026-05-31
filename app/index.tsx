// Entry route — checks Clerk auth state and routes accordingly.
//
// Three states:
//   1. Not signed in → /(auth)/sign-in
//   2. Signed in, but hasn't completed FunFund onboarding → /(onboarding)/welcome
//   3. Signed in + onboarded → /(tabs)
//
// `hasOnboarded` is local-only state in v1. In Phase 2B we'll back it with a
// `profiles.onboarded_at` column synced from Supabase.

import { useAuth } from '@clerk/clerk-expo';
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useStore } from '@/stores/useStore';
import { colors } from '@/theme/colors';

export default function Index() {
  const { isLoaded, isSignedIn } = useAuth();
  const hasOnboarded = useStore((s) => s.hasOnboarded);

  if (!isLoaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!isSignedIn) return <Redirect href="/(auth)/sign-in" />;
  if (!hasOnboarded) return <Redirect href="/(onboarding)/welcome" />;
  return <Redirect href="/(tabs)" />;
}
