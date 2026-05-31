// useSync — hydrates Zustand from Supabase on first sign-in (so a new device
// rehydrates the user's data) and pushes local changes back up.
//
// Strategy:
//   1. On mount (user signed in): fetch the user's row from each table.
//   2. If a row exists, hydrate Zustand from it and mark hydrated.
//   3. Subscribe to Zustand changes; whenever budget/preferences/activities
//      change, debounce-push the latest state to Supabase.
//   4. Last-write-wins on conflict — fine for a personal app.
//
// New device flow: sign in with same email via Clerk → Clerk JWT issued →
// useSync pulls user's data → Zustand hydrates → all tabs show their data.

import { useAuth } from '@clerk/clerk-expo';
import { useEffect, useRef } from 'react';
import { useStore } from '@/stores/useStore';
import { useSupabase, isSupabaseConfigured } from '@/lib/supabase';
import type { Activity, Budget, Preferences } from '@/types';

const PUSH_DEBOUNCE_MS = 1500;

export function useSync() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const supabase = useSupabase();
  const hydrated = useRef(false);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate from cloud on sign-in.
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId || !isSupabaseConfigured) return;
    if (hydrated.current) return;

    let cancelled = false;
    (async () => {
      try {
        const [budgetRow, prefsRow, activitiesRows] = await Promise.all([
          supabase.from('budgets').select('*').eq('user_id', userId).maybeSingle(),
          supabase.from('preferences').select('*').eq('user_id', userId).maybeSingle(),
          supabase.from('activities').select('*').eq('user_id', userId).order('occurred_at', { ascending: false }),
        ]);

        if (cancelled) return;

        const state = useStore.getState();

        // Budget — only adopt cloud if local is empty (don't overwrite a fresh local edit during boot).
        if (budgetRow.data && !state.budget) {
          const b: Budget = {
            amount: Number(budgetRow.data.amount),
            period: budgetRow.data.period,
            rollover: budgetRow.data.rollover,
            currency: budgetRow.data.currency,
            startedAt: budgetRow.data.started_at,
            spent: Number(budgetRow.data.spent),
          };
          state.setBudget(b);
        }

        // Preferences — same rule.
        if (prefsRow.data && !state.preferences) {
          const p: Preferences = {
            interests: prefsRow.data.interests ?? [],
            dislikes: prefsRow.data.dislikes ?? [],
            freeWindows: prefsRow.data.free_windows ?? [],
            radiusMiles: prefsRow.data.radius_miles ?? 20,
            city: prefsRow.data.city ?? undefined,
            vibe: prefsRow.data.vibe ?? undefined,
          };
          state.setPreferences(p);
        }

        // Activities — merge by id (cloud wins for entries we already have).
        if (activitiesRows.data && activitiesRows.data.length > 0) {
          const cloudActivities: Activity[] = activitiesRows.data.map((r: Record<string, unknown>) => ({
            id: String(r.id),
            title: String(r.title),
            category: r.category as Activity['category'],
            cost: Number(r.cost),
            occurredAt: String(r.occurred_at),
            status: r.status as Activity['status'],
            rating: r.rating ? (Number(r.rating) as Activity['rating']) : undefined,
            notes: r.notes ? String(r.notes) : undefined,
          }));
          const localById = new Map(state.activities.map((a) => [a.id, a]));
          for (const a of cloudActivities) localById.set(a.id, a);
          useStore.setState({ activities: [...localById.values()].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)) });
        }

        // If this user has either a budget or preferences in the cloud, mark
        // them as onboarded so a returning user on a new device skips the wizard.
        if ((budgetRow.data || prefsRow.data) && !state.hasOnboarded) {
          state.finishOnboarding();
        }

        hydrated.current = true;
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[sync] hydrate failed:', e instanceof Error ? e.message : e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, userId, supabase]);

  // Subscribe to local changes; debounce-push to Supabase.
  useEffect(() => {
    if (!isSignedIn || !userId || !isSupabaseConfigured) return;

    const unsubscribe = useStore.subscribe((state, prev) => {
      // Only push after hydration to avoid uploading the empty defaults.
      if (!hydrated.current) return;

      // What changed?
      const budgetChanged = state.budget !== prev.budget;
      const preferencesChanged = state.preferences !== prev.preferences;
      const activitiesChanged = state.activities !== prev.activities;
      if (!budgetChanged && !preferencesChanged && !activitiesChanged) return;

      // Debounce so we don't fire 5 writes per render burst.
      if (pushTimer.current) clearTimeout(pushTimer.current);
      pushTimer.current = setTimeout(() => {
        void pushAll(state, userId, supabase);
      }, PUSH_DEBOUNCE_MS);
    });

    return () => {
      unsubscribe();
      if (pushTimer.current) clearTimeout(pushTimer.current);
    };
  }, [isSignedIn, userId, supabase]);
}

async function pushAll(
  state: ReturnType<typeof useStore.getState>,
  userId: string,
  supabase: ReturnType<typeof useSupabase>
) {
  try {
    if (state.budget) {
      await supabase.from('budgets').upsert({
        user_id: userId,
        amount: state.budget.amount,
        period: state.budget.period,
        rollover: state.budget.rollover,
        currency: state.budget.currency,
        started_at: state.budget.startedAt,
        spent: state.budget.spent,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
    }
    if (state.preferences) {
      await supabase.from('preferences').upsert({
        user_id: userId,
        interests: state.preferences.interests,
        dislikes: state.preferences.dislikes,
        free_windows: state.preferences.freeWindows,
        radius_miles: state.preferences.radiusMiles,
        city: state.preferences.city ?? null,
        vibe: state.preferences.vibe ?? null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' });
    }
    if (state.activities.length > 0) {
      const rows = state.activities.map((a) => ({
        id: a.id,
        user_id: userId,
        title: a.title,
        category: a.category,
        cost: a.cost,
        occurred_at: a.occurredAt,
        status: a.status,
        rating: a.rating ?? null,
        notes: a.notes ?? null,
      }));
      await supabase.from('activities').upsert(rows, { onConflict: 'id' });
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[sync] push failed:', e instanceof Error ? e.message : e);
  }
}
