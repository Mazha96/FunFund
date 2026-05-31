// Pure budget math — no React, no async. Easy to unit-test later.

import { addDays, addMonths, differenceInDays, isAfter, parseISO } from 'date-fns';
import type { Budget } from '@/types';

export function periodLengthDays(period: Budget['period']): number {
  return period === 'weekly' ? 7 : 30;
}

export function periodEndsAt(budget: Budget): Date {
  const start = parseISO(budget.startedAt);
  return budget.period === 'weekly' ? addDays(start, 7) : addMonths(start, 1);
}

export function isPeriodOver(budget: Budget, now: Date = new Date()): boolean {
  return isAfter(now, periodEndsAt(budget));
}

export function remaining(budget: Budget): number {
  return Math.max(0, budget.amount - budget.spent);
}

export function percentSpent(budget: Budget): number {
  if (budget.amount === 0) return 0;
  return Math.min(1, budget.spent / budget.amount);
}

export function dailyBurn(budget: Budget, now: Date = new Date()): number {
  const start = parseISO(budget.startedAt);
  const elapsed = Math.max(1, differenceInDays(now, start) + 1);
  return budget.spent / elapsed;
}

/**
 * Roll a budget forward into the next period, applying rollover policy.
 * Reset: leftover discarded. Rollover: leftover added to next period.
 */
export function rollForward(budget: Budget, now: Date = new Date()): Budget {
  const leftover = budget.rollover === 'rollover' ? remaining(budget) : 0;
  return {
    ...budget,
    spent: 0,
    amount: budget.amount + leftover,
    startedAt: now.toISOString(),
  };
}

export function formatMoney(amount: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}
