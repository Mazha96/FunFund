import { View, Text, StyleSheet, ScrollView, Pressable, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth, useUser } from '@clerk/clerk-expo';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { useStore } from '@/stores/useStore';
import { formatMoney } from '@/lib/budget';

export default function SettingsScreen() {
  const router = useRouter();
  const budget = useStore((s) => s.budget);
  const preferences = useStore((s) => s.preferences);
  const reset = useStore((s) => s.reset);
  const { signOut } = useAuth();
  const { user } = useUser();

  const onReset = () => {
    Alert.alert(
      'Start over?',
      'This wipes your budget, preferences, and history. Useful for testing.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Wipe',
          style: 'destructive',
          onPress: () => {
            reset();
            router.replace('/(onboarding)/welcome');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Settings</Text>
          <Text style={styles.heading}>You're in charge</Text>
        </View>

        <Section title="Budget">
          {budget ? (
            <Row
              label={`${formatMoney(budget.amount, budget.currency)} per ${budget.period === 'weekly' ? 'week' : 'month'}`}
              hint={`${budget.rollover === 'rollover' ? 'Rolls over' : 'Resets'} each period`}
              onPress={() => router.push('/(onboarding)/budget')}
            />
          ) : (
            <Row label="No budget yet" hint="Tap to set one" onPress={() => router.push('/(onboarding)/budget')} />
          )}
        </Section>

        <Section title="Preferences">
          <Row
            label={preferences?.interests.length ? `${preferences.interests.length} interests` : 'Not set'}
            hint={preferences?.city ? `Within ${preferences.radiusMiles} mi of ${preferences.city}` : `Within ${preferences?.radiusMiles ?? 20} mi`}
            onPress={() => router.push('/(onboarding)/preferences')}
          />
        </Section>

        <Section title="Account">
          <Row
            label={user?.primaryEmailAddress?.emailAddress ?? 'Signed in'}
            hint="Tap to sign out"
            onPress={() => {
              Alert.alert('Sign out?', '', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Sign out',
                  style: 'destructive',
                  onPress: async () => {
                    await signOut();
                    router.replace('/');
                  },
                },
              ]);
            }}
          />
        </Section>

        <Section title="Coming next">
          <Text style={styles.coming}>
            One-tap booking through Stripe, push notifications for upcoming
            plans, and a "Pro" tier for unlimited daily picks. Sign in on
            another device with the same email to find all your data already
            synced.
          </Text>
        </Section>

        <Pressable style={styles.dangerBtn} onPress={onReset}>
          <Text style={styles.dangerText}>Wipe local data (debug)</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.xl, paddingHorizontal: spacing.lg }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={{ marginTop: spacing.sm }}>{children}</View>
    </View>
  );
}

function Row({ label, hint, onPress }: { label: string; hint?: string; onPress?: () => void }) {
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint && <Text style={styles.rowHint}>{hint}</Text>}
      </View>
      <Text style={styles.rowChevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  eyebrow: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 1.4 },
  heading: { ...typography.display, fontSize: 28, marginTop: spacing.xs },
  sectionTitle: { ...typography.caption, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowLabel: { ...typography.body, fontWeight: '600' },
  rowHint: { ...typography.caption, marginTop: 2 },
  rowChevron: { color: colors.textMuted, fontSize: 24, paddingHorizontal: spacing.sm },
  coming: { ...typography.caption, lineHeight: 20 },
  dangerBtn: {
    marginTop: spacing.xxl,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    alignItems: 'center',
  },
  dangerText: { color: colors.danger, fontWeight: '600' },
});
