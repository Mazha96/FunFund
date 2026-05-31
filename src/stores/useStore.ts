// Global app state. Persisted to AsyncStorage so the app boots with your
// budget + prefs already loaded. When Supabase auth is added later, we'll
// hydrate from Supabase on login and treat AsyncStorage as a cache.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Activity, Budget, Preferences } from '@/types';
import { isPeriodOver, rollForward } from '@/lib/budget';

interface AppState {
  hasOnboarded: boolean;
  budget: Budget | null;
  preferences: Preferences | null;
  activities: Activity[];

  setBudget: (b: Budget) => void;
  setPreferences: (p: Preferences) => void;
  finishOnboarding: () => void;

  logActivity: (a: Activity) => void;
  removeActivity: (id: string) => void;
  /** Update a single activity's cost. If completed, applies the delta to the budget. */
  updateActivityCost: (id: string, newCost: number) => void;

  /** Run on app boot — bumps the budget into a new period if it expired. */
  rolloverIfNeeded: () => void;

  /** Wipe everything (debug / "start over"). */
  reset: () => void;
}

const DEFAULT_BUDGET: Budget = {
  amount: 50,
  period: 'weekly',
  rollover: 'reset',
  currency: 'USD',
  startedAt: new Date().toISOString(),
  spent: 0,
};

const DEFAULT_PREFERENCES: Preferences = {
  interests: [],
  dislikes: [],
  radiusMiles: 20,
  freeWindows: [],
  vibe: 'mixed',
};

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      hasOnboarded: false,
      budget: null,
      preferences: null,
      activities: [],

      setBudget: (budget) => set({ budget }),
      setPreferences: (preferences) => set({ preferences }),
      finishOnboarding: () => set({ hasOnboarded: true }),

      logActivity: (activity) => {
        const state = get();
        const next = [activity, ...state.activities];
        // If completed, deduct from current budget.
        if (activity.status === 'completed' && state.budget) {
          set({
            activities: next,
            budget: { ...state.budget, spent: state.budget.spent + activity.cost },
          });
        } else {
          set({ activities: next });
        }
      },

      updateActivityCost: (id, newCost) => {
        const state = get();
        const target = state.activities.find((a) => a.id === id);
        if (!target) return;
        const delta = newCost - target.cost;
        const next = state.activities.map((a) => (a.id === id ? { ...a, cost: newCost } : a));
        if (target.status === 'completed' && state.budget && delta !== 0) {
          set({
            activities: next,
            budget: {
              ...state.budget,
              spent: Math.max(0, state.budget.spent + delta),
            },
          });
        } else {
          set({ activities: next });
        }
      },

      removeActivity: (id) => {
        const state = get();
        const removed = state.activities.find((a) => a.id === id);
        const next = state.activities.filter((a) => a.id !== id);
        if (removed && removed.status === 'completed' && state.budget) {
          set({
            activities: next,
            budget: {
              ...state.budget,
              spent: Math.max(0, state.budget.spent - removed.cost),
            },
          });
        } else {
          set({ activities: next });
        }
      },

      rolloverIfNeeded: () => {
        const { budget } = get();
        if (budget && isPeriodOver(budget)) {
          set({ budget: rollForward(budget) });
        }
      },

      reset: () =>
        set({
          hasOnboarded: false,
          budget: null,
          preferences: null,
          activities: [],
        }),
    }),
    {
      name: 'funfund-state-v1',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);

export const defaults = { DEFAULT_BUDGET, DEFAULT_PREFERENCES };
