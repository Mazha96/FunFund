import { View, Text, StyleSheet } from 'react-native';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { formatMoney } from '@/lib/budget';
import type { Activity } from '@/types';
import { format, parseISO } from 'date-fns';

interface Props {
  activity: Activity;
}

export function ActivityRow({ activity }: Props) {
  const date = format(parseISO(activity.occurredAt), 'EEE, MMM d');
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{activity.title}</Text>
        <Text style={styles.meta}>
          {date} · {activity.category}
          {activity.rating ? ` · ${'★'.repeat(activity.rating)}` : ''}
        </Text>
        {activity.notes ? <Text style={styles.notes}>{activity.notes}</Text> : null}
      </View>
      <Text style={styles.cost}>{formatMoney(activity.cost)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.md,
    alignItems: 'center',
  },
  title: {
    ...typography.body,
    fontWeight: '600',
  },
  meta: {
    ...typography.caption,
    marginTop: 2,
  },
  notes: {
    ...typography.caption,
    marginTop: spacing.xs,
    fontStyle: 'italic',
  },
  cost: {
    ...typography.body,
    fontWeight: '700',
    color: colors.accent,
    minWidth: 60,
    textAlign: 'right',
  },
});
