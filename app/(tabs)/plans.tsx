import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { format, parseISO, isAfter, isBefore } from 'date-fns';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { useStore } from '@/stores/useStore';
import { formatMoney } from '@/lib/budget';
import { PriceEntryModal } from '@/components/PriceEntryModal';
import type { Activity } from '@/types';

export default function PlansScreen() {
  const activities = useStore((s) => s.activities);
  const removeActivity = useStore((s) => s.removeActivity);
  const logActivity = useStore((s) => s.logActivity);
  const [priceModalFor, setPriceModalFor] = useState<Activity | null>(null);

  const planned = useMemo(
    () =>
      activities
        .filter((a) => a.status === 'planned')
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)),
    [activities]
  );

  // The Search tab uses a far-future sentinel (year 2099) for items added from
  // a place that has no real date. Anything beyond ~6 months out — OR anything
  // we can't parse a date for — we treat as "no committed date" → "Possible
  // fun" instead of either "Upcoming" or "Overdue". Hugo wants those undated
  // items to feel inviting, not late.
  const SIX_MONTHS_OUT = new Date(Date.now() + 1000 * 60 * 60 * 24 * 180);
  const isFlexible = (a: Activity) => {
    if (!a.occurredAt) return true;
    try {
      const d = parseISO(a.occurredAt);
      if (Number.isNaN(d.getTime())) return true;
      return isAfter(d, SIX_MONTHS_OUT);
    } catch {
      return true;
    }
  };
  const flexible = planned.filter(isFlexible);
  const upcoming = planned.filter((a) => {
    if (isFlexible(a)) return false;
    try { return isAfter(parseISO(a.occurredAt), new Date()); } catch { return false; }
  });
  const past = planned.filter((a) => {
    if (isFlexible(a)) return false;
    try { return isBefore(parseISO(a.occurredAt), new Date()); } catch { return false; }
  });

  const completePlan = (a: Activity, cost: number) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    removeActivity(a.id);
    logActivity({
      ...a,
      id: `done-${Date.now()}`,
      cost,
      status: 'completed',
      occurredAt: new Date().toISOString(),
    });
  };

  const onComplete = (a: Activity) => {
    if (!a.cost || a.cost <= 0) {
      setPriceModalFor(a);
      return;
    }
    completePlan(a, a.cost);
  };

  const onCancel = (a: Activity) => {
    Alert.alert('Cancel this plan?', a.title, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel plan',
        style: 'destructive',
        onPress: () => {
          Haptics.selectionAsync();
          removeActivity(a.id);
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Plans</Text>
          <Text style={styles.heading}>What's coming up</Text>
        </View>

        {planned.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="bookmark-outline" size={36} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Nothing planned yet</Text>
            <Text style={styles.emptyBody}>
              Tap "Add to plans" on any pick or search result to save it for later.
            </Text>
          </View>
        ) : (
          <>
            {upcoming.length > 0 && (
              <Section title={`Upcoming (${upcoming.length})`}>
                {upcoming.map((a) => (
                  <PlanRow key={a.id} activity={a} onComplete={onComplete} onCancel={onCancel} />
                ))}
              </Section>
            )}
            {flexible.length > 0 && (
              <Section title={`Possible fun (${flexible.length})`}>
                {flexible.map((a) => (
                  <PlanRow key={a.id} activity={a} flexible onComplete={onComplete} onCancel={onCancel} />
                ))}
              </Section>
            )}
            {past.length > 0 && (
              <Section title={`Overdue (${past.length})`}>
                {past.map((a) => (
                  <PlanRow key={a.id} activity={a} onComplete={onComplete} onCancel={onCancel} />
                ))}
              </Section>
            )}
          </>
        )}
      </ScrollView>
      <PriceEntryModal
        visible={priceModalFor !== null}
        activityTitle={priceModalFor?.title}
        onCancel={() => setPriceModalFor(null)}
        onSubmit={(cost) => {
          if (priceModalFor) completePlan(priceModalFor, cost);
          setPriceModalFor(null);
        }}
      />
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.lg }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function PlanRow({
  activity,
  flexible,
  onComplete,
  onCancel,
}: {
  activity: Activity;
  flexible?: boolean;
  onComplete: (a: Activity) => void;
  onCancel: (a: Activity) => void;
}) {
  // Flexible items have no real date — show "Anytime" instead of the bogus far-future.
  let dateLabel = flexible ? 'Anytime' : '';
  if (!flexible) {
    try { dateLabel = format(parseISO(activity.occurredAt), 'EEE, MMM d'); } catch {}
  }

  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{activity.title}</Text>
        <Text style={styles.rowMeta}>
          {dateLabel}
          {' · '}
          {activity.category}
          {activity.cost ? ` · ${formatMoney(activity.cost)}` : ''}
        </Text>
        {activity.notes && <Text style={styles.notes}>{activity.notes}</Text>}
      </View>
      <View style={styles.actions}>
        <Pressable style={styles.iconBtn} onPress={() => onCancel(activity)} hitSlop={8}>
          <Ionicons name="close" size={18} color={colors.danger} />
        </Pressable>
        <Pressable style={[styles.iconBtn, styles.iconBtnPrimary]} onPress={() => onComplete(activity)} hitSlop={8}>
          <Ionicons name="checkmark" size={18} color={colors.bg} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  eyebrow: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 1.4 },
  heading: { ...typography.display, fontSize: 28, marginTop: spacing.xs },
  empty: { padding: spacing.xxl, alignItems: 'center', gap: spacing.sm },
  emptyTitle: { ...typography.title, marginTop: spacing.md },
  emptyBody: { ...typography.caption, textAlign: 'center', paddingHorizontal: spacing.lg },
  sectionTitle: {
    ...typography.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingHorizontal: spacing.lg,
  },
  sectionBody: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowTitle: { ...typography.body, fontWeight: '600' },
  rowMeta: { ...typography.caption, marginTop: 2 },
  notes: { ...typography.caption, fontStyle: 'italic', marginTop: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconBtnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
});
