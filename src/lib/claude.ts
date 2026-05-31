// Client-side wrapper around the `suggest-activities` Supabase Edge Function.
//
// The Edge Function holds the Anthropic API key and (in Phase 2B) the Google
// Places + Ticketmaster + Eventbrite + SeatGeek keys. The phone never sees them.

import type { SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured } from './supabase';
import type { Budget, Preferences, Suggestion } from '@/types';

interface SuggestArgs {
  budget: Budget;
  preferences: Preferences;
  remaining: number;
  count?: number;
  /** Lat/lng once we wire up GPS in Phase 2B. */
  location?: { lat: number; lng: number };
  /** IDs of recently-shown picks so refresh gives new results. */
  excludeIds?: string[];
}

const MOCK_SUGGESTIONS: Suggestion[] = [
  {
    id: 'mock-1',
    title: 'Topgolf — 1 hour bay',
    category: 'experience',
    estimatedCost: 38,
    durationMinutes: 60,
    vibe: 'Casual, social, low-effort fun',
    why: 'Matches your "active but chill" vibe and fits your Saturday window',
    travelMinutes: 18,
    source: 'mock',
  },
  {
    id: 'mock-2',
    title: 'Tonchin Ramen — solo dinner',
    category: 'food',
    estimatedCost: 22,
    durationMinutes: 45,
    vibe: 'Cozy, warm, pretty quick',
    why: "You said 'good ramen' — this is the highest-rated spot within your radius",
    travelMinutes: 12,
    source: 'mock',
  },
  {
    id: 'mock-3',
    title: 'The Vault — escape room',
    category: 'experience',
    estimatedCost: 32,
    durationMinutes: 90,
    vibe: 'Puzzle-heavy, 60 min in the room',
    why: "You haven't done this one yet and it has a 4.8★ from puzzle fans",
    travelMinutes: 22,
    source: 'mock',
  },
];

/**
 * Calls the suggest-activities Edge Function. If Supabase isn't configured
 * yet, returns mock data so the app stays demoable.
 */
export async function suggestActivities(
  args: SuggestArgs,
  supabase: SupabaseClient | null
): Promise<Suggestion[]> {
  const { budget, preferences, remaining, count = 3, location } = args;

  if (!isSupabaseConfigured || !supabase) {
    return MOCK_SUGGESTIONS.slice(0, count).map((s) => ({
      ...s,
      estimatedCost: Math.min(s.estimatedCost, remaining),
    }));
  }

  const { data, error } = await supabase.functions.invoke('suggest-activities', {
    body: { budget, preferences, remaining, count, location, excludeIds: args.excludeIds },
  });

  if (error) {
    // eslint-disable-next-line no-console
    console.warn('[FunFund] suggest-activities failed, falling back to mock:', error.message);
    return MOCK_SUGGESTIONS.slice(0, count);
  }

  // Surface server-side debug info to Metro terminal — invaluable when the
  // Supabase dashboard logs aren't accessible.
  if (data?.meta) {
    // eslint-disable-next-line no-console
    console.log('[Picks] server meta:', JSON.stringify(data.meta, null, 2));
  }

  return (data?.suggestions ?? []) as Suggestion[];
}
