import { View, Text, StyleSheet } from 'react-native';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { formatMoney, percentSpent, remaining } from '@/lib/budget';
import type { Budget } from '@/types';

interface Props {
  budget: Budget;
}

export function BudgetHeader({ budget }: Props) {
  const pct = percentSpent(budget);
  const left = remaining(budget);
  const overLimit = pct >= 1;

  return (
    <View style={styles.card}>
      <Text style={styles.label}>
        {budget.period === 'weekly' ? 'This week' : 'This month'}
      </Text>
      <View style={styles.amountRow}>
        <Text style={styles.amount}>{formatMoney(left, budget.currency)}</Text>
        <Text style={styles.amountSub}>left of {formatMoney(budget.amount, budget.currency)}</Text>
      </View>
      <View style={styles.barTrack}>
        <View
          style={[
            styles.barFill,
            { width: `${Math.min(100, pct * 100)}%`, backgroundColor: overLimit ? colors.danger : colors.accent },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: {
    ...typography.caption,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  amount: {
    ...typography.display,
  },
  amountSub: {
    ...typography.caption,
  },
  barTrack: {
    marginTop: spacing.md,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
});
