// suggest-activities — the recommendation engine.
//
// Design goals (in priority order):
//   1. Always return real picks — never empty unless we genuinely have no data.
//   2. Variety — no two picks of the same category, no recently-shown items.
//   3. Personalization — explicit interests get strong weight, dislikes are vetoes.
//   4. Context — time of day, vibe, day of week shape what we surface.
//   5. Cheap — works at $0 Anthropic spend; AI is optional polish.
//
// Architecture:
//
//   buildQueries()        → 3-4 query themes (interests + time + vibe + wildcard)
//        ↓
//   gatherCandidates()    → fan out to places-search × N + events-search, dedupe
//        ↓
//   scoreCandidates()     → multi-factor scoring per candidate
//        ↓
//   diversifyAndPick()    → top-N with category variety + exclude-recent filter
//        ↓
//   composeSuggestion()   → human-readable "why" + "vibe" copy (no AI needed)
//
// Anthropic, when configured, gets a final "polish" pass — but if it errors,
// we still return the algorithmic picks as-is.

// @ts-expect-error: Deno-style import resolved at deploy time
import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { corsHeaders, jsonResponse, requireUser, UnauthorizedError } from '../_shared/auth.ts';
import { checkRateLimit, RateLimitError } from '../_shared/rateLimit.ts';
import { fetchPlaces } from '../_shared/placesSearch.ts';
import { fetchEvents } from '../_shared/eventsSearch.ts';

declare const Deno: { env: { get(k: string): string | undefined } };

// ─── Types ───────────────────────────────────────────────────────────────────

interface RequestBody {
  budget: { amount: number; period: 'weekly' | 'monthly'; currency: string; spent: number };
  preferences: {
    interests: string[];
    dislikes: string[];
    freeWindows: string[];
    city?: string;
    radiusMiles: number;
    vibe?: string;
  };
  remaining: number;
  count?: number;
  location?: { lat: number; lng: number };
  /** IDs of recently-shown picks the client wants to exclude this round. */
  excludeIds?: string[];
}

interface PlaceCandidate {
  kind: 'place';
  id: string;
  name: string;
  category: string;
  categoryDisplay?: string;
  rating?: number;
  ratingCount?: number;
  priceLevel?: number;
  address?: string;
  description?: string;
  hoursToday?: string;
  url?: string;
  queryWeight: number;
}

interface EventCandidate {
  kind: 'event';
  id: string;
  title: string;
  category: string;
  startsAt: string;
  venueName?: string;
  city?: string;
  url?: string;
  priceMin?: number;
  priceMax?: number;
  source?: string;
}

type Candidate = PlaceCandidate | EventCandidate;
type ScoredCandidate = Candidate & { score: number };

interface Suggestion {
  id: string;
  title: string;
  category: 'food' | 'experience' | 'event' | 'gaming' | 'outdoors' | 'other';
  /** Real numeric price if known (event tickets). 0 = unknown, ask on log. */
  estimatedCost: number;
  /** Google $-tier (1–4) — used when estimatedCost is unknown. */
  priceLevel?: number;
  /** Upper end of event price range. */
  priceMax?: number;
  durationMinutes: number;
  vibe: string;
  why: string;
  travelMinutes?: number;
  bookingUrl?: string;
  source: string;
}

// ─── Query expansion ─────────────────────────────────────────────────────────
// We do 3-4 parallel Google Places queries per request. Each one is biased
// toward a different facet of the user (interest, time-of-day, vibe, discovery).

interface SearchQuery {
  query: string;
  weight: number; // multiplier on the score of every result from this query
  source: 'interest' | 'time' | 'vibe' | 'wildcard';
}

function buildQueries(body: RequestBody): SearchQuery[] {
  const { preferences: p } = body;
  const out: SearchQuery[] = [];
  const hour = new Date().getHours();

  // 1. Interests — strongest signal. Take up to 2 to leave room for variety.
  const shuffledInterests = shuffle(p.interests).slice(0, 2);
  for (const interest of shuffledInterests) {
    out.push({ query: interest, weight: 1.2, source: 'interest' });
  }

  // 2. Time-of-day — surfaces meals or activities that fit the user's clock.
  let timeQuery: string;
  if (hour < 11) timeQuery = pick(['popular brunch spots', 'best coffee shops', 'breakfast restaurants']);
  else if (hour < 16) timeQuery = pick(['popular lunch spots', 'best cafes', 'unique restaurants']);
  else if (hour < 20) timeQuery = pick(['top dinner restaurants', 'happy hour spots', 'best ramen']);
  else timeQuery = pick(['late night food', 'cocktail bars', 'live music venues']);
  out.push({ query: timeQuery, weight: 0.9, source: 'time' });

  // 3. Vibe-aware discovery — push the user toward places matching their mood.
  const vibe = p.vibe ?? 'mixed';
  const vibeQueries: Record<string, string[]> = {
    chill: ['cozy hidden gem cafe', 'quiet bookstore cafe', 'relaxed wine bar', 'park with views'],
    social: ['popular hangout spot', 'busy restaurant friends', 'arcade bar', 'rooftop bar'],
    active: ['fun things to do nearby', 'escape room', 'mini golf', 'bowling alley'],
    mixed: ['popular things to do nearby', 'best entertainment', 'unique local experiences'],
  };
  out.push({ query: pick(vibeQueries[vibe] ?? vibeQueries.mixed), weight: 1.0, source: 'vibe' });

  // 4. Guaranteed wildcard — ensures we ALWAYS have at least one query that
  // returns generic popular results, no matter what the user's preferences are.
  out.push({ query: 'highly rated things to do', weight: 0.7, source: 'wildcard' });

  return out.slice(0, 4);
}

// ─── Fetch candidates ────────────────────────────────────────────────────────

interface GatherDebug {
  locationProvided: boolean;
  queries: { query: string; count: number }[];
  eventsCount: number;
  eventsStats?: { ticketmaster: number; eventbrite: number; seatgeek: number; bandsintown: number };
}

async function gatherCandidates(_req: Request, body: RequestBody, debug: GatherDebug): Promise<Candidate[]> {
  if (!body.location) {
    debug.locationProvided = false;
    return [];
  }
  debug.locationProvided = true;

  const queries = buildQueries(body);
  const radiusMeters = Math.round(body.preferences.radiusMiles * 1609);

  // Direct in-process calls — no HTTP, no gateway. The HTTP endpoints
  // (places-search, events-search) still exist for the Search tab; they're
  // thin wrappers around these same shared functions.
  const placePromises = queries.map((q) =>
    fetchPlaces({
      query: q.query,
      lat: body.location!.lat,
      lng: body.location!.lng,
      radiusMeters,
      maxResults: 8, // 4 queries × 8 = 32 place candidates, plenty for 6 picks
    }).then((places) => ({ q, places }))
  );

  const eventsPromise = fetchEvents({
    lat: body.location.lat,
    lng: body.location.lng,
    radiusMiles: body.preferences.radiusMiles,
    maxResults: 15,
  });

  const [placeResultsArr, eventResult] = await Promise.all([
    Promise.all(placePromises),
    eventsPromise,
  ]);

  const seenPlaceIds = new Set<string>();
  const places: PlaceCandidate[] = [];
  for (const { q, places: list } of placeResultsArr) {
    debug.queries.push({ query: q.query, count: list.length });
    for (const p of list) {
      if (seenPlaceIds.has(p.id)) continue;
      seenPlaceIds.add(p.id);
      places.push({
        kind: 'place',
        id: p.id,
        name: p.name,
        category: p.category,
        categoryDisplay: p.categoryDisplay,
        rating: p.rating,
        ratingCount: p.ratingCount,
        priceLevel: p.priceLevel,
        address: p.address,
        description: p.description,
        hoursToday: p.hoursToday,
        url: p.googleMapsUrl ?? p.websiteUrl,
        queryWeight: q.weight,
      });
    }
  }

  const events: EventCandidate[] = [];
  debug.eventsCount = eventResult.events.length;
  debug.eventsStats = eventResult.stats;
  for (const e of eventResult.events) {
    events.push({
      kind: 'event',
      id: e.id,
      title: e.title,
      category: e.category,
      startsAt: e.startsAt,
      venueName: e.venueName,
      city: e.city,
      url: e.url,
      priceMin: e.priceMin,
      priceMax: e.priceMax,
      source: e.source,
    });
  }

  return [...places, ...events];
}

// ─── Scoring ─────────────────────────────────────────────────────────────────
//
// Score is roughly 0-100. Higher is better.
//
//   Rating quality      0–40   (rating × 8)
//   Popularity          0–15   (log of review count, capped)
//   Interest match      0–20   (exact substring hit in name or category)
//   Budget fit          ±25    (bonus for affordable, hard penalty for over)
//   Time match          0–10   (event soon, or place open now)
//   Query weight        ×0.85–1.2 (multiplier from the query that surfaced it)
//   Dislike             −200   (effectively excludes)

function priceFromLevel(level?: number): number {
  return [0, 12, 25, 55, 100][level ?? 2] ?? 25;
}

function scorePlace(p: PlaceCandidate, body: RequestBody): number {
  let s = 0;
  s += (p.rating ?? 3.5) * 8;
  s += Math.min(15, Math.log10((p.ratingCount ?? 1) + 1) * 5);

  // Budget — soft penalty so users always see picks. UI marks over-budget items.
  const cost = p.priceLevel !== undefined ? priceFromLevel(p.priceLevel) : 20;
  if (body.remaining > 0) {
    if (cost > body.remaining * 2) s -= 50;        // way over → push down
    else if (cost > body.remaining) s -= 10;        // a bit over → soft demote
    else if (cost <= body.remaining * 0.4) s += 5;  // very affordable → bonus
  } // if remaining is 0, don't penalize at all — user can decide

  // Interest match (any explicit interest substring in name or category)
  const lowerName = p.name.toLowerCase();
  const lowerCat = (p.categoryDisplay ?? p.category).toLowerCase();
  for (const i of body.preferences.interests) {
    const lower = i.toLowerCase();
    if (lowerName.includes(lower) || lowerCat.includes(lower)) {
      s += 20;
      break;
    }
  }

  // Dislike veto
  for (const d of body.preferences.dislikes) {
    const lower = d.toLowerCase();
    if (lowerName.includes(lower) || lowerCat.includes(lower)) {
      s -= 200;
      break;
    }
  }

  // Open-now bonus (we have hoursToday from places-search; rough heuristic)
  if (p.hoursToday && !p.hoursToday.toLowerCase().includes('closed')) s += 3;

  return s * p.queryWeight;
}

function scoreEvent(e: EventCandidate, body: RequestBody): number {
  let s = 35; // base — events are inherently interesting
  const cost = e.priceMin ?? 30;
  if (body.remaining > 0) {
    if (cost > body.remaining * 2) s -= 50;
    else if (cost > body.remaining) s -= 10;
  }

  const startTs = new Date(e.startsAt).getTime();
  const daysUntil = (startTs - Date.now()) / 86400000;
  if (daysUntil < 0) s -= 200; // past
  else if (daysUntil < 7) s += 12;
  else if (daysUntil > 30) s -= 8;

  const lowerTitle = e.title.toLowerCase();
  const lowerCat = e.category.toLowerCase();
  for (const i of body.preferences.interests) {
    const lower = i.toLowerCase();
    if (lowerTitle.includes(lower) || lowerCat.includes(lower)) {
      s += 18;
      break;
    }
  }
  for (const d of body.preferences.dislikes) {
    const lower = d.toLowerCase();
    if (lowerTitle.includes(lower) || lowerCat.includes(lower)) {
      s -= 200;
      break;
    }
  }

  return s;
}

function scoreCandidates(candidates: Candidate[], body: RequestBody): ScoredCandidate[] {
  return candidates.map((c) => ({
    ...c,
    score: c.kind === 'place' ? scorePlace(c, body) : scoreEvent(c, body),
  }));
}

// ─── Diversity + exclusion ───────────────────────────────────────────────────

function simpleCategoryOf(c: Candidate): Suggestion['category'] {
  const raw = c.kind === 'place' ? (c.categoryDisplay ?? c.category) : c.category;
  const lower = raw.toLowerCase();
  if (lower.includes('food') || lower.includes('restaurant') || lower.includes('cafe') || lower.includes('coffee') || lower.includes('bakery') || lower.includes('bar')) return 'food';
  if (lower.includes('park') || lower.includes('outdoor') || lower.includes('garden')) return 'outdoors';
  if (lower.includes('arcade') || lower.includes('gaming') || lower.includes('bowling')) return 'gaming';
  if (c.kind === 'event' || lower.includes('concert') || lower.includes('music') || lower.includes('comedy') || lower.includes('theater') || lower.includes('sport')) return 'event';
  return 'experience';
}

function diversifyAndPick(
  scored: ScoredCandidate[],
  count: number,
  excludeIds: Set<string>
): ScoredCandidate[] {
  // Don't filter by score > 0 — we'd rather show low-scoring picks than nothing.
  // The really hostile candidates (dislike vetoes at -200) still get sorted to the bottom.
  const sorted = scored.slice().sort((a, b) => b.score - a.score);
  const picked: ScoredCandidate[] = [];
  const seenIds = new Set<string>();
  const categoryCounts = new Map<string, number>();

  // Pass 1: diversify by category. Cap = ceil(count/2) so a 6-pick batch can
  // have up to 3 of any single category — enough room for variety even when
  // all the high-quality candidates are restaurants.
  const perCategoryCap = Math.max(2, Math.ceil(count / 2));
  for (const c of sorted) {
    if (picked.length >= count) break;
    if (c.score < -50) break; // skip hostile candidates entirely
    const id = c.kind === 'place' ? c.name.toLowerCase() : c.title.toLowerCase();
    if (seenIds.has(id) || excludeIds.has(id)) continue;
    const cat = simpleCategoryOf(c);
    if ((categoryCounts.get(cat) ?? 0) >= perCategoryCap) continue;
    seenIds.add(id);
    categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
    picked.push(c);
  }

  // Pass 2: if still short, drop diversity entirely and grab top-scoring remainders.
  if (picked.length < count) {
    for (const c of sorted) {
      if (picked.length >= count) break;
      if (c.score < -100) break; // truly excluded
      const id = c.kind === 'place' ? c.name.toLowerCase() : c.title.toLowerCase();
      if (seenIds.has(id) || excludeIds.has(id)) continue;
      seenIds.add(id);
      picked.push(c);
    }
  }

  return picked;
}

// ─── Composition (Claude-free copy) ──────────────────────────────────────────

function composePick(c: ScoredCandidate, body: RequestBody): Suggestion {
  if (c.kind === 'place') return composePlace(c, body);
  return composeEvent(c, body);
}

function composePlace(c: PlaceCandidate, body: RequestBody): Suggestion {
  // Don't fabricate an absolute price for places. Pass priceLevel through and
  // leave estimatedCost at 0 — the UI shows "$$" and prompts for the real
  // amount when the user marks it done.
  const interestMatch = body.preferences.interests.find((i) => {
    const lower = i.toLowerCase();
    return c.name.toLowerCase().includes(lower) || (c.categoryDisplay ?? c.category).toLowerCase().includes(lower);
  });
  // Prefer Google's editorial summary as the vibe — it's already curated.
  const vibe = c.description ?? vibeFromCategory(c.categoryDisplay ?? c.category);
  // Compose "why this matches you" with whatever facts we have.
  let why: string;
  if (interestMatch && c.rating) {
    why = `Matches your "${interestMatch}" interest — ${c.rating}★ from ${formatCount(c.ratingCount)} people`;
  } else if (interestMatch) {
    why = `Matches your "${interestMatch}" interest`;
  } else if (c.rating && (c.ratingCount ?? 0) > 100) {
    why = `${c.rating}★ from ${formatCount(c.ratingCount)} people — highly rated near you`;
  } else if (c.rating) {
    why = `${c.rating}★ rating — a solid pick nearby`;
  } else {
    why = 'Highly rated near you';
  }
  return {
    id: c.id,
    title: c.name,
    category: simpleCategoryOf(c),
    estimatedCost: 0, // Place — unknown absolute. UI shows priceLevel.
    priceLevel: c.priceLevel,
    durationMinutes: durationForCategory(simpleCategoryOf(c)),
    vibe,
    why,
    bookingUrl: c.url,
    source: 'algorithm',
  };
}

function composeEvent(c: EventCandidate, body: RequestBody): Suggestion {
  const cost = c.priceMin ?? 0;
  const startDate = new Date(c.startsAt);
  const dayName = startDate.toLocaleDateString('en-US', { weekday: 'long' });
  const dateStr = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const interestMatch = body.preferences.interests.find((i) => {
    const lower = i.toLowerCase();
    return c.title.toLowerCase().includes(lower) || c.category.toLowerCase().includes(lower);
  });
  const vibe = c.venueName ? `Live at ${c.venueName}` : `${c.category} event`;
  let why: string;
  if (interestMatch) {
    why = `Matches your "${interestMatch}" interest — ${dayName} ${dateStr}`;
  } else {
    why = `Coming up ${dayName}, ${dateStr}${c.priceMin !== undefined ? `, from $${c.priceMin}` : ''}`;
  }
  return {
    id: c.id,
    title: c.title,
    category: 'event',
    estimatedCost: cost,
    priceMax: c.priceMax,
    durationMinutes: 120,
    vibe,
    why,
    bookingUrl: c.url,
    source: c.source ?? 'algorithm',
  };
}

function vibeFromCategory(category: string): string {
  const lower = category.toLowerCase();
  if (lower.includes('cafe') || lower.includes('coffee')) return 'Cozy spot for a quick stop';
  if (lower.includes('bar') || lower.includes('pub')) return 'Casual, social atmosphere';
  if (lower.includes('restaurant')) return 'Sit-down meal nearby';
  if (lower.includes('escape')) return 'Puzzle-heavy, ~60 min in the room';
  if (lower.includes('arcade') || lower.includes('bowling')) return 'Active, hands-on fun';
  if (lower.includes('park') || lower.includes('outdoor')) return 'Outdoors and easygoing';
  if (lower.includes('museum') || lower.includes('gallery')) return 'Quiet, contemplative';
  if (lower.includes('theme') || lower.includes('park')) return 'Big, bold, all-day';
  return 'Worth checking out';
}

function durationForCategory(cat: Suggestion['category']): number {
  switch (cat) {
    case 'food': return 60;
    case 'event': return 120;
    case 'outdoors': return 90;
    case 'gaming': return 75;
    default: return 75;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function pick<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }
function formatCount(n?: number): string {
  if (!n) return 'many';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

// ─── Handler ─────────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const user = await requireUser(req);
    await checkRateLimit(user.userId, 'suggest-activities');

    const body = (await req.json()) as RequestBody;
    const count = body.count ?? 3;
    const excludeIds = new Set((body.excludeIds ?? []).map((s) => s.toLowerCase()));

    const debug: GatherDebug = { locationProvided: false, queries: [], eventsCount: 0 };

    // 1. Gather candidates from Google + events APIs.
    let candidates = await gatherCandidates(req, body, debug);

    // If sparse, expand radius once and retry.
    if (candidates.length < count * 3 && body.location) {
      const expandedBody: RequestBody = {
        ...body,
        preferences: { ...body.preferences, radiusMiles: body.preferences.radiusMiles * 2 },
      };
      const more = await gatherCandidates(req, expandedBody, debug);
      const seen = new Set(candidates.map((c) => c.kind === 'place' ? c.name.toLowerCase() : c.title.toLowerCase()));
      for (const c of more) {
        const id = c.kind === 'place' ? c.name.toLowerCase() : c.title.toLowerCase();
        if (!seen.has(id)) { candidates.push(c); seen.add(id); }
      }
    }

    // 2. Score everything.
    const scored = scoreCandidates(candidates, body);
    const topScores = scored.slice(0, 5).map((c) => ({
      name: (c.kind === 'place' ? c.name : c.title).slice(0, 40),
      score: Math.round(c.score),
    }));

    // 3. Diversify + apply exclusions.
    const picked = diversifyAndPick(scored, count, excludeIds);

    // 4. Compose human-readable suggestions.
    const suggestions = picked.map((c) => composePick(c, body));

    return jsonResponse({
      suggestions,
      meta: {
        source: 'algorithm',
        // Debug info — surface it in response so it shows in the client's
        // Metro terminal even when the dashboard logs aren't accessible.
        locationProvided: debug.locationProvided,
        queries: debug.queries,
        eventsCount: debug.eventsCount,
        candidatesConsidered: candidates.length,
        topScores,
        excluded: excludeIds.size,
        picked: picked.length,
      },
    });
  } catch (e: unknown) {
    if (e instanceof UnauthorizedError) return jsonResponse({ error: e.message }, 401);
    if (e instanceof RateLimitError) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 429,
        headers: {
          'content-type': 'application/json',
          'retry-after': String(e.retryAfterSeconds),
          ...corsHeaders,
        },
      });
    }
    return jsonResponse({ error: e instanceof Error ? e.message : 'unknown' }, 500);
  }
});
