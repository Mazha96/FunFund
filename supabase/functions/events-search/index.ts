// events-search HTTP endpoint — thin wrapper around _shared/eventsSearch.ts.
// Used by the Search tab. suggest-activities calls fetchEvents directly.

// @ts-expect-error: Deno-style import resolved at deploy time
import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { corsHeaders, jsonResponse, requireUser, UnauthorizedError } from '../_shared/auth.ts';
import { checkRateLimit, RateLimitError } from '../_shared/rateLimit.ts';
import { fetchEvents, type EventsSearchArgs } from '../_shared/eventsSearch.ts';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const user = await requireUser(req);
    await checkRateLimit(user.userId, 'events-search');
    const body = (await req.json()) as EventsSearchArgs;
    const result = await fetchEvents(body);
    return jsonResponse({ events: result.events, cached: result.cached, stats: result.stats });
  } catch (e: unknown) {
    if (e instanceof UnauthorizedError) return jsonResponse({ error: e.message }, 401);
    if (e instanceof RateLimitError) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': String(e.retryAfterSeconds), ...corsHeaders },
      });
    }
    return jsonResponse({ error: e instanceof Error ? e.message : 'unknown' }, 500);
  }
});
