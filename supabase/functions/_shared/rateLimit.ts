// Per-user, per-action sliding window rate limiter.
// Uses the touch_rate_limit() Postgres function defined in schema.sql.
//
// Defaults are deliberately tight for free-tier API safety. Tune in code.

import { adminClient } from './cache.ts';

export interface RateLimitConfig {
  /** Window length in seconds. Default 1 day. */
  windowSeconds?: number;
  /** Max requests per user per window. */
  max: number;
}

// Per-user, per-day caps. These are deliberately tight — they bound the
// MAXIMUM Anthropic + Google bill per user per day. Bump if usage shows you
// have headroom; lower if a single misbehaving user is burning quota.
export const RATE_LIMITS: Record<string, RateLimitConfig> = {
  'suggest-activities': { windowSeconds: 24 * 60 * 60, max: 10 },
  'places-search':      { windowSeconds: 24 * 60 * 60, max: 40 },
  'events-search':      { windowSeconds: 24 * 60 * 60, max: 20 },
};

export class RateLimitError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`Rate limit exceeded. Try again in ${retryAfterSeconds}s.`);
    this.name = 'RateLimitError';
  }
}

export async function checkRateLimit(userId: string, action: string): Promise<void> {
  const cfg = RATE_LIMITS[action];
  if (!cfg) return;
  const window = cfg.windowSeconds ?? 24 * 60 * 60;

  const supabase = adminClient();
  const { data, error } = await supabase.rpc('touch_rate_limit', {
    p_user_id: userId,
    p_action: action,
    p_window_seconds: window,
  });

  if (error) {
    // Fail-open: if the rate-limit table is misbehaving, don't block users.
    // eslint-disable-next-line no-console
    console.warn('[rate-limit] rpc failed, allowing request:', error.message);
    return;
  }

  const row = Array.isArray(data) ? data[0] : data;
  const count: number = row?.count ?? 0;

  if (count > cfg.max) {
    const startedAt = new Date(row.window_started_at).getTime();
    const retryAfter = Math.max(1, Math.ceil((startedAt + window * 1000 - Date.now()) / 1000));
    throw new RateLimitError(retryAfter);
  }
}
