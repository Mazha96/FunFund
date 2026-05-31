import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { startOfWeek, endOfWeek, format, parseISO, isThisWeek, isAfter, subWeeks } from 'date-fns';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { useStore } from '@/stores/useStore';
import { ActivityRow } from '@/components/ActivityRow';
import { PriceEntryModal } from '@/components/PriceEntryModal';
import { formatMoney } from '@/lib/budget';
import type { Activity } from '@/types';

interface WeekGroup {
  weekStart: Date;
  label: string;
  items: Activity[];
  spent: number;
}

function groupByWeek(activities: Activity[]): WeekGroup[] {
  const groups = new Map<string, WeekGroup>();
  const now = new Date();
  const lastWeekStart = startOfWeek(subWeeks(now, 1), { weekStartsOn: 1 }); // Monday-start

  for (const a of activities) {
    let date: Date;
    try { date = parseISO(a.occurredAt); } catch { continue; }
    const ws = startOfWeek(date, { weekStartsOn: 1 });
    const we = endOfWeek(date, { weekStartsOn: 1 });
    const key = ws.toISOString();

    let label: string;
    if (isThisWeek(date, { weekStartsOn: 1 })) label = 'This week';
    else if (!isAfter(ws, lastWeekStart) && !isAfter(lastWeekStart, ws)) label = 'Last week';
    else label = `${format(ws, 'MMM d')} – ${format(we, 'MMM d')}`;

    const existing = groups.get(key);
    if (existing) {
      existing.items.push(a);
      existing.spent += a.cost;
    } else {
      groups.set(key, { weekStart: ws, label, items: [a], spent: a.cost });
    }
  }

  // Sort weeks newest first; sort items within a week newest first.
  return [...groups.values()]
    .sort((a, b) => b.weekStart.getTime() - a.weekStart.getTime())
    .map((g) => ({ ...g, items: g.items.slice().sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)) }));
}

export default function HistoryScreen() {
  const activities = useStore((s) => s.activities);
  const updateActivityCost = useStore((s) => s.updateActivityCost);
  const [editing, setEditing] = useState<Activity | null>(null);

  const completed = useMemo(() => activities.filter((a) => a.status === 'completed'), [activities]);
  const weeks = useMemo(() => groupByWeek(completed), [completed]);

  const stats = useMemo(() => {
    const totalSpent = completed.reduce((sum, a) => sum + a.cost, 0);
    const byCategory = new Map<string, number>();
    for (const a of completed) byCategory.set(a.category, (byCategory.get(a.category) ?? 0) + 1);
    const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      count: completed.length,
      totalSpent,
      topCategory: top ? `${top[0]} (${top[1]})` : '—',
    };
  }, [completed]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>History</Text>
          <Text style={styles.heading}>What you actually did</Text>
        </View>

        <View style={styles.statsRow}>
          <StatBox label="Activities" value={String(stats.count)} />
          <StatBox label="Total spent" value={formatMoney(stats.totalSpent)} />
          <StatBox label="Top type" value={stats.topCategory} />
        </View>

        {completed.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Nothing logged yet</Text>
            <Text style={styles.emptyBody}>
              When you book or do something from your picks, it'll show up here. Tap any row to edit the cost.
            </Text>
          </View>
        ) : (
          weeks.map((w) => (
            <View key={w.weekStart.toISOString()} style={{ marginTop: spacing.lg }}>
              <View style={styles.weekHeader}>
                <Text style={styles.weekLabel}>{w.label}</Text>
                <Text style={styles.weekTotal}>{formatMoney(w.spent)}</Text>
              </View>
              <View style={styles.list}>
                {w.items.map((a) => (
                  <Pressable key={a.id} onPress={() => setEditing(a)}>
                    <ActivityRow activity={a} />
                  </Pressable>
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <PriceEntryModal
        visible={editing !== null}
        mode="edit"
        activityTitle={editing?.title}
        initialValue={editing?.cost}
        onCancel={() => setEditing(null)}
        onSubmit={(cost) => {
          if (editing) updateActivityCost(editing.id, cost);
          setEditing(null);
        }}
      />
    </SafeAreaView>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  eyebrow: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 1.4 },
  heading: { ...typography.display, fontSize: 28, marginTop: spacing.xs },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statLabel: { ...typography.caption },
  statValue: { ...typography.body, fontWeight: '700', marginTop: spacing.xs },
  emptyBox: { padding: spacing.xxl, alignItems: 'center' },
  emptyTitle: { ...typography.title, marginBottom: spacing.xs },
  emptyBody: { ...typography.caption, textAlign: 'center' },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  weekLabel: { ...typography.caption, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1.2 },
  weekTotal: { ...typography.body, fontWeight: '700', color: colors.accent },
  list: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
});
