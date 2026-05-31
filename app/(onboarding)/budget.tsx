import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { useStore, defaults } from '@/stores/useStore';
import type { BudgetPeriod, RolloverPolicy } from '@/types';

const PRESETS = [25, 50, 100, 200, 500];

export default function BudgetSetup() {
  const router = useRouter();
  const setBudget = useStore((s) => s.setBudget);

  const [amount, setAmount] = useState(50);
  const [period, setPeriod] = useState<BudgetPeriod>('weekly');
  const [rollover, setRollover] = useState<RolloverPolicy>('reset');

  const onContinue = () => {
    setBudget({
      ...defaults.DEFAULT_BUDGET,
      amount,
      period,
      rollover,
      startedAt: new Date().toISOString(),
    });
    router.push('/(onboarding)/preferences');
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between' }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
      <View>
        <Text style={styles.step}>Step 1 of 2</Text>
        <Text style={styles.title}>Pick your fun budget</Text>
        <Text style={styles.subtitle}>You can change this any time.</Text>

        <View style={styles.amountWrap}>
          <Text style={styles.amountHint}>Tap to type any amount</Text>
          <View style={styles.amountRow}>
            <Text style={styles.dollarSign}>$</Text>
            <TextInput
              style={styles.amountInput}
              value={String(amount)}
              onChangeText={(t) => {
                const n = parseInt(t.replace(/[^0-9]/g, ''), 10);
                setAmount(Number.isFinite(n) ? n : 0);
              }}
              keyboardType="number-pad"
              selectTextOnFocus
              maxLength={5}
            />
          </View>
          <View style={styles.amountUnderline} />
        </View>

        <Text style={styles.presetsLabel}>Or pick a quick amount</Text>
        <View style={styles.presets}>
          {PRESETS.map((p) => (
            <Pressable
              key={p}
              style={[styles.preset, amount === p && styles.presetActive]}
              onPress={() => setAmount(p)}
            >
              <Text style={[styles.presetText, amount === p && styles.presetTextActive]}>${p}</Text>
            </Pressable>
          ))}
        </View>

        <Group label="How often?">
          <Toggle
            options={[
              { id: 'weekly', label: 'Weekly' },
              { id: 'monthly', label: 'Monthly' },
            ]}
            value={period}
            onChange={(v) => setPeriod(v as BudgetPeriod)}
          />
        </Group>

        <Group label="What happens to leftovers?">
          <Toggle
            options={[
              { id: 'reset', label: 'Reset' },
              { id: 'rollover', label: 'Rollover' },
            ]}
            value={rollover}
            onChange={(v) => setRollover(v as RolloverPolicy)}
          />
          <Text style={styles.hint}>
            {rollover === 'reset'
              ? "Each period starts fresh. Use it or lose it."
              : 'Unspent money rolls into next period — bigger splurges allowed.'}
          </Text>
        </Group>
      </View>

      <Pressable style={styles.cta} onPress={onContinue}>
        <Text style={styles.ctaText}>Continue</Text>
      </Pressable>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.xl }}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={{ marginTop: spacing.sm }}>{children}</View>
    </View>
  );
}

function Toggle({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={styles.toggle}>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <Pressable
            key={o.id}
            style={[styles.toggleOption, active && styles.toggleActive]}
            onPress={() => onChange(o.id)}
          >
            <Text style={[styles.toggleText, active && styles.toggleTextActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: spacing.xl, justifyContent: 'space-between', paddingVertical: spacing.lg },
  step: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 1.4 },
  title: { ...typography.display, fontSize: 30, marginTop: spacing.sm },
  subtitle: { ...typography.caption, marginTop: spacing.xs },
  amountWrap: { alignItems: 'center', marginTop: spacing.xl, marginBottom: spacing.md },
  amountHint: { ...typography.caption, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1.4, color: colors.accent },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', marginTop: spacing.xs },
  amountUnderline: { height: 2, width: 160, backgroundColor: colors.accent, marginTop: 4, borderRadius: 1 },
  dollarSign: { fontSize: 36, color: colors.textMuted, fontWeight: '700' },
  amountInput: {
    fontSize: 64,
    fontWeight: '800',
    color: colors.text,
    minWidth: 130,
    textAlign: 'center',
  },
  presetsLabel: { ...typography.caption, textTransform: 'uppercase', letterSpacing: 1.2, fontWeight: '600', textAlign: 'center', marginBottom: spacing.sm },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center' },
  preset: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  presetText: { color: colors.text, fontWeight: '600' },
  presetTextActive: { color: colors.bg },
  groupLabel: { ...typography.caption, fontWeight: '600', color: colors.text },
  toggle: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toggleOption: { flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radius.pill },
  toggleActive: { backgroundColor: colors.accent },
  toggleText: { color: colors.textMuted, fontWeight: '600' },
  toggleTextActive: { color: colors.bg },
  hint: { ...typography.caption, marginTop: spacing.sm },
  cta: { backgroundColor: colors.accent, paddingVertical: spacing.lg, borderRadius: radius.pill, alignItems: 'center' },
  ctaText: { color: colors.bg, fontWeight: '700', fontSize: 16 },
});
