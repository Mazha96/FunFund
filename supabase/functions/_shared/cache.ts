// Postgres-backed cache for places + events responses.
// Expensive APIs (Google Places especially) are called only on cache miss.
//
// Cache keys are deterministic strings: `<source>|<lat>,<lng>|<query>|<radius>`
// Lat/lng are rounded to a 0.01 grid (~1km) so nearby calls share cache rows.

// @ts-expect-error: Deno-style import resolved at deploy time
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

let _admin: ReturnType<typeof createClient> | null = null;

/**
 * Service-role Supabase client. Bypasses RLS — use only inside trusted
 * Edge Function code, never near user-facing logic.
 */
export function adminClient() {
  if (_admin) return _admin;
  // @ts-expect-error: Deno globals at runtime
  const url = Deno.env.get('SUPABASE_URL');
  // @ts-expect-error: Deno globals at runtime
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) throw new Error('Supabase service env not configured');
  _admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  return _admin;
}

const PLACES_TABLE = 'places_cache';
const EVENTS_TABLE = 'events_cache';

interface CacheRow {
  cache_key: string;
  payload: unknown;
  fetched_at: string;
  expires_at: string;
}

async function readCache(table: string, cacheKey: string): Promise<unknown | null> {
  const supabase = adminClient();
  const { data, error } = await supabase
    .from(table)
    .select('payload, expires_at')
    .eq('cache_key', cacheKey)
    .maybeSingle();
  if (error || !data) return null;
  if (new Date(data.expires_at) < new Date()) return null;
  return data.payload;
}

async function writeCache(
  table: string,
  cacheKey: string,
  payload: unknown,
  ttlSeconds: number
): Promise<void> {
  const supabase = adminClient();
  const expires = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  await supabase
    .from(table)
    .upsert({ cache_key: cacheKey, payload, expires_at: expires } as Partial<CacheRow>);
}

export const placesCache = {
  read: (key: string) => readCache(PLACES_TABLE, key),
  write: (key: string, payload: unknown, ttlSeconds = 7 * 24 * 60 * 60) =>
    writeCache(PLACES_TABLE, key, payload, ttlSeconds),
};

export const eventsCache = {
  read: (key: string) => readCache(EVENTS_TABLE, key),
  write: (key: string, payload: unknown, ttlSeconds = 24 * 60 * 60) =>
    writeCache(EVENTS_TABLE, key, payload, ttlSeconds),
};

/** Build a deterministic cache key from query parameters. */
export function buildCacheKey(parts: Record<string, unknown>): string {
  return Object.keys(parts)
    .sort()
    .map((k) => `${k}=${String(parts[k])}`)
    .join('|');
}

/** Round to a 0.01° grid (~1km) so nearby callers share cache rows. */
export function gridLatLng(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}
