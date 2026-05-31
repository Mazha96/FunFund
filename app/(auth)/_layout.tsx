import { useAuth } from '@clerk/clerk-expo';
import { Redirect, Stack } from 'expo-router';
import { colors } from '@/theme/colors';

export default function AuthLayout() {
  const { isSignedIn } = useAuth();

  // If already signed in, bounce back to the entry router so it picks
  // the right destination (onboarding vs tabs).
  if (isSignedIn) return <Redirect href="/" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: 'slide_from_right',
      }}
    />
  );
}
