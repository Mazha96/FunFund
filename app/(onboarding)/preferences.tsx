import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, Keyboard, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { useStore, defaults } from '@/stores/useStore';
import { PreferenceChip } from '@/components/PreferenceChip';
import type { Preferences } from '@/types';

const INTEREST_PRESETS = [
  'ramen', 'tacos', 'sushi', 'pizza', 'brunch', 'coffee shops', 'bakeries',
  'theme parks', 'escape rooms', 'arcades', 'bowling', 'mini golf', 'live music',
  'concerts', 'comedy shows', 'sports', 'art galleries', 'museums', 'movies',
  'hiking', 'parks', 'beaches', 'street food', 'rooftop bars', 'wine bars',
  'cocktails', 'vintage shops', 'bookstores', 'farmers markets',
];

const DISLIKE_PRESETS = ['bars', 'clubs', 'crowded events', 'late nights', 'fast food', 'chain restaurants'];

const VIBES: Array<{ id: NonNullable<Preferences['vibe']>; label: string }> = [
  { id: 'chill', label: 'Chill' },
  { id: 'social', label: 'Social' },
  { id: 'active', label: 'Active' },
  { id: 'mixed', label: 'Mixed' },
];

// 7 days × 4 time-of-day blocks. User taps any cell to mark themselves free.
// Stored as strings like "Wed evening" so they remain human-readable in the
// preferences object and match the existing freeWindows[] field.
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const PERIODS = ['Morning', 'Afternoon', 'Evening', 'Late'] as const;

export default function PreferencesSetup() {
  const router = useRouter();
  const setPreferences = useStore((s) => s.setPreferences);
  const finishOnboarding = useStore((s) => s.finishOnboarding);

  const [interests, setInterests] = useState<string[]>([]);
  const [customInterest, setCustomInterest] = useState('');
  const [dislikes, setDislikes] = useState<string[]>([]);
  const [windows, setWindows] = useState<string[]>([]);
  const [city, setCity] = useState('');
  const [radiusMiles, setRadiusMiles] = useState('20');
  const [vibe, setVibe] = useState<NonNullable<Preferences['vibe']>>('mixed');

  const toggle = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const addCustomInterest = () => {
    const trimmed = customInterest.trim().toLowerCase();
    if (!trimmed) return;
    if (interests.includes(trimmed)) {
      setCustomInterest('');
      return;
    }
    setInterests([...interests, trimmed]);
    setCustomInterest('');
    Keyboard.dismiss();
  };

  const cellKey = (day: string, period: string) => `${day} ${period.toLowerCase()}`;

  const onFinish = () => {
    setPreferences({
      ...defaults.DEFAULT_PREFERENCES,
      interests,
      dislikes,
      freeWindows: windows,
      city: city.trim() || undefined,
      radiusMiles: Math.max(1, parseInt(radiusMiles, 10) || 20),
      vibe,
    });
    finishOnboarding();
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Text style={styles.step}>Step 2 of 2</Text>
        <Text style={styles.title}>What do you actually like?</Text>
        <Text style={styles.subtitle}>
          The more we know, the better your picks. You can change any of this later in settings.
        </Text>

        <Section title="Interests">
          <ChipRow items={INTEREST_PRESETS} selected={interests} onToggle={(i) => toggle(interests, setInterests, i)} />
          {/* Custom interests user has added (not in presets) appear as removable chips */}
          {interests.filter((i) => !INTEREST_PRESETS.includes(i)).length > 0 && (
            <View style={[styles.chipRow, { marginTop: spacing.sm }]}>
              {interests
                .filter((i) => !INTEREST_PRESETS.includes(i))
                .map((custom) => (
                  <PreferenceChip
                    key={custom}
                    label={`+ ${custom}`}
                    selected
                    onPress={() => toggle(interests, setInterests, custom)}
                  />
                ))}
            </View>
          )}
          <View style={styles.customRow}>
            <TextInput
              style={styles.customInput}
              placeholder="Add your own — boba tea, vintage records…"
              placeholderTextColor={colors.textMuted}
              value={customInterest}
              onChangeText={setCustomInterest}
              onSubmitEditing={addCustomInterest}
              returnKeyType="done"
              autoCapitalize="none"
            />
            <Pressable
              style={[styles.addBtn, !customInterest.trim() && { opacity: 0.4 }]}
              onPress={addCustomInterest}
              disabled={!customInterest.trim()}
            >
              <Ionicons name="add" size={22} color={colors.bg} />
            </Pressable>
          </View>
        </Section>

        <Section title="Hard nos">
          <ChipRow items={DISLIKE_PRESETS} selected={dislikes} onToggle={(i) => toggle(dislikes, setDislikes, i)} variant="negative" />
        </Section>

        <Section title="When are you free?">
          <Text style={styles.gridHint}>Tap any block — your picks will lean toward things that fit these windows.</Text>
          <View style={styles.gridWrap}>
            <View style={styles.gridHeaderRow}>
              <View style={styles.gridLabelCell} />
              {DAYS.map((d) => (
                <View key={d} style={styles.gridHeaderCell}>
                  <Text style={styles.gridHeaderText}>{d}</Text>
                </View>
              ))}
            </View>
            {PERIODS.map((period) => (
              <View key={period} style={styles.gridRow}>
                <View style={styles.gridLabelCell}>
                  <Text style={styles.gridLabel}>{period}</Text>
                </View>
                {DAYS.map((day) => {
                  const k = cellKey(day, period);
                  const on = windows.includes(k);
                  return (
                    <Pressable
                      key={k}
                      style={[styles.gridCell, on && styles.gridCellOn]}
                      onPress={() => toggle(windows, setWindows, k)}
                    />
                  );
                })}
              </View>
            ))}
          </View>
        </Section>

        <Section title="Where are you?">
          <View style={styles.locRow}>
            <TextInput
              style={[styles.input, { flex: 2 }]}
              placeholder="City (optional)"
              placeholderTextColor={colors.textMuted}
              value={city}
              onChangeText={setCity}
            />
            <View style={[styles.input, styles.miles]}>
              <TextInput
                style={{ color: colors.text, fontSize: 16, flex: 1 }}
                value={radiusMiles}
                onChangeText={(t) => setRadiusMiles(t.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                maxLength={3}
              />
              <Text style={{ color: colors.textMuted }}>mi</Text>
            </View>
          </View>
        </Section>

        <Section title="Overall vibe">
          <View style={styles.vibeRow}>
            {VIBES.map((v) => (
              <PreferenceChip key={v.id} label={v.label} selected={vibe === v.id} onPress={() => setVibe(v.id)} />
            ))}
          </View>
        </Section>
      </ScrollView>

      <Pressable style={styles.cta} onPress={onFinish}>
        <Text style={styles.ctaText}>Done — show me picks</Text>
      </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.xl }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={{ marginTop: spacing.sm }}>{children}</View>
    </View>
  );
}

function ChipRow({ items, selected, onToggle, variant }: { items: string[]; selected: string[]; onToggle: (item: string) => void; variant?: 'positive' | 'negative' }) {
  return (
    <View style={styles.chipRow}>
      {items.map((item) => (
        <PreferenceChip key={item} label={item} selected={selected.includes(item)} onPress={() => onToggle(item)} variant={variant} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: spacing.xl },
  scroll: { paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  step: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 1.4 },
  title: { ...typography.display, fontSize: 28, marginTop: spacing.sm },
  subtitle: { ...typography.caption, marginTop: spacing.xs },
  sectionTitle: { ...typography.body, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  customRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  customInput: {
    flex: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.md,
    borderRadius: radius.md, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 14,
  },
  addBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center',
  },
  gridHint: { ...typography.caption, marginBottom: spacing.sm },
  gridWrap: { gap: 4 },
  gridHeaderRow: { flexDirection: 'row', alignItems: 'center' },
  gridRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  gridLabelCell: { width: 70, paddingRight: spacing.sm },
  gridLabel: { ...typography.caption, fontSize: 12, color: colors.textMuted },
  gridHeaderCell: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  gridHeaderText: { ...typography.caption, fontSize: 11, fontWeight: '600' },
  gridCell: {
    flex: 1, height: 32, borderRadius: 6,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  gridCellOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  locRow: { flexDirection: 'row', gap: spacing.sm },
  input: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.md,
    borderRadius: radius.md, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 16,
  },
  miles: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flex: 1 },
  vibeRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  cta: {
    backgroundColor: colors.accent, paddingVertical: spacing.lg,
    borderRadius: radius.pill, alignItems: 'center', marginVertical: spacing.lg,
  },
  ctaText: { color: colors.bg, fontWeight: '700', fontSize: 16 },
});
