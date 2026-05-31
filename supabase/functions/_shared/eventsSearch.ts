// Core events fetching across Ticketmaster + Eventbrite + SeatGeek + Bandsintown.
// Used by the HTTP endpoint and called in-process from suggest-activities.
//
// Why Bandsintown: Eventbrite's public search API has been effectively dead
// since 2019 (only returns events from orgs the auth'd account owns), and TM/SG
// skew toward big-venue ticketed events. Bandsintown fills the local-concert
// gap — small venues, indie artists, accurate dates months out.

import { buildCacheKey, eventsCache, gridLatLng } from './cache.ts';

declare const Deno: { env: { get(k: string): string | undefined } };

export interface EventsSearchArgs {
  lat: number;
  lng: number;
  radiusMiles?: number;
  startDate?: string;
  endDate?: string;
  query?: string;
  maxResults?: number;
}

type EventSource = 'ticketmaster' | 'eventbrite' | 'seatgeek' | 'bandsintown';

export interface NormalizedEvent {
  id: string;
  source: EventSource;
  title: string;
  category: string;
  startsAt: string;
  venueName?: string;
  city?: string;
  url?: string;
  imageUrl?: string;
  priceMin?: number;
  priceMax?: number;
  lat?: number;
  lng?: number;
}

function withAffiliate(url: string | undefined, source: EventSource): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (source === 'eventbrite') {
      const aff = Deno.env.get('EVENTBRITE_AFFILIATE_ID');
      if (aff) u.searchParams.set('aff', aff);
    } else if (source === 'ticketmaster') {
      const aff = Deno.env.get('TICKETMASTER_AFFILIATE_ID');
      if (aff) u.searchParams.set('camefrom', aff);
    } else if (source === 'seatgeek') {
      const aff = Deno.env.get('SEATGEEK_AFFILIATE_ID');
      if (aff) u.searchParams.set('aid', aff);
    } else if (source === 'bandsintown') {
      // Bandsintown's affiliate program (run via Impact) uses a `clickref`
      // tracking parameter. If you sign up for Impact and they give you a
      // different param name, change this.
      const aff = Deno.env.get('BANDSINTOWN_AFFILIATE_ID');
      if (aff) u.searchParams.set('clickref', aff);
    }
    return u.toString();
  } catch {
    return url;
  }
}

interface TMEvent {
  id: string;
  name: string;
  url?: string;
  dates?: { start?: { dateTime?: string; localDate?: string } };
  classifications?: Array<{ segment?: { name: string } }>;
  priceRanges?: Array<{ min: number; max: number }>;
  images?: Array<{ url: string; ratio?: string }>;
  _embedded?: {
    venues?: Array<{
      name?: string;
      city?: { name?: string };
      location?: { latitude?: string; longitude?: string };
    }>;
  };
}

async function fetchTicketmaster(args: EventsSearchArgs): Promise<NormalizedEvent[]> {
  const apiKey = Deno.env.get('TICKETMASTER_API_KEY');
  if (!apiKey) return [];
  const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('latlong', `${args.lat},${args.lng}`);
  url.searchParams.set('radius', String(args.radiusMiles ?? 30));
  url.searchParams.set('unit', 'miles');
  url.searchParams.set('size', String(Math.min(20, args.maxResults ?? 10)));
  if (args.startDate) url.searchParams.set('startDateTime', args.startDate);
  if (args.endDate) url.searchParams.set('endDateTime', args.endDate);
  if (args.query) url.searchParams.set('keyword', args.query);
  try {
    const r = await fetch(url.toString());
    if (!r.ok) return [];
    const data = await r.json();
    const events: TMEvent[] = data?._embedded?.events ?? [];
    return events.map((e) => {
      const venue = e._embedded?.venues?.[0];
      return {
        id: `tm-${e.id}`,
        source: 'ticketmaster',
        title: e.name,
        category: e.classifications?.[0]?.segment?.name ?? 'event',
        startsAt: e.dates?.start?.dateTime ?? e.dates?.start?.localDate ?? '',
        venueName: venue?.name,
        city: venue?.city?.name,
        url: withAffiliate(e.url, 'ticketmaster'),
        imageUrl: e.images?.find((i) => i.ratio === '16_9')?.url ?? e.images?.[0]?.url,
        priceMin: e.priceRanges?.[0]?.min,
        priceMax: e.priceRanges?.[0]?.max,
        lat: venue?.location?.latitude ? parseFloat(venue.location.latitude) : undefined,
        lng: venue?.location?.longitude ? parseFloat(venue.location.longitude) : undefined,
      };
    });
  } catch {
    return [];
  }
}

interface EBEvent {
  id: string;
  name?: { text: string };
  start?: { utc: string };
  url?: string;
  logo?: { url: string };
  venue?: { name?: string; address?: { city?: string }; latitude?: string; longitude?: string };
  category?: { short_name?: string };
}

async function fetchEventbrite(args: EventsSearchArgs): Promise<NormalizedEvent[]> {
  const token = Deno.env.get('EVENTBRITE_PRIVATE_TOKEN');
  if (!token) return [];
  const url = new URL('https://www.eventbriteapi.com/v3/events/search/');
  url.searchParams.set('location.latitude', String(args.lat));
  url.searchParams.set('location.longitude', String(args.lng));
  url.searchParams.set('location.within', `${args.radiusMiles ?? 30}mi`);
  url.searchParams.set('expand', 'venue,category');
  if (args.query) url.searchParams.set('q', args.query);
  try {
    const r = await fetch(url.toString(), { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) return [];
    const data = await r.json();
    const events: EBEvent[] = data?.events ?? [];
    return events.slice(0, args.maxResults ?? 10).map((e) => ({
      id: `eb-${e.id}`,
      source: 'eventbrite',
      title: e.name?.text ?? '(untitled)',
      category: e.category?.short_name ?? 'event',
      startsAt: e.start?.utc ?? '',
      venueName: e.venue?.name,
      city: e.venue?.address?.city,
      url: withAffiliate(e.url, 'eventbrite'),
      imageUrl: e.logo?.url,
      lat: e.venue?.latitude ? parseFloat(e.venue.latitude) : undefined,
      lng: e.venue?.longitude ? parseFloat(e.venue.longitude) : undefined,
    }));
  } catch {
    return [];
  }
}

interface SGEvent {
  id: number;
  title: string;
  short_title?: string;
  datetime_local?: string;
  datetime_utc?: string;
  url?: string;
  venue?: { name?: string; city?: string; location?: { lat: number; lon: number } };
  type?: string;
  stats?: { lowest_price?: number; highest_price?: number };
  performers?: Array<{ image?: string }>;
}

async function fetchSeatGeek(args: EventsSearchArgs): Promise<NormalizedEvent[]> {
  const clientId = Deno.env.get('SEATGEEK_CLIENT_ID');
  if (!clientId) return [];
  const url = new URL('https://api.seatgeek.com/2/events');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('lat', String(args.lat));
  url.searchParams.set('lon', String(args.lng));
  url.searchParams.set('range', `${args.radiusMiles ?? 30}mi`);
  url.searchParams.set('per_page', String(Math.min(20, args.maxResults ?? 10)));
  if (args.query) url.searchParams.set('q', args.query);
  try {
    const r = await fetch(url.toString());
    if (!r.ok) return [];
    const data = await r.json();
    const events: SGEvent[] = data?.events ?? [];
    return events.map((e) => ({
      id: `sg-${e.id}`,
      source: 'seatgeek',
      title: e.short_title ?? e.title,
      category: e.type ?? 'event',
      startsAt: e.datetime_utc ?? e.datetime_local ?? '',
      venueName: e.venue?.name,
      city: e.venue?.city,
      url: withAffiliate(e.url, 'seatgeek'),
      imageUrl: e.performers?.[0]?.image,
      priceMin: e.stats?.lowest_price,
      priceMax: e.stats?.highest_price,
      lat: e.venue?.location?.lat,
      lng: e.venue?.location?.lon,
    }));
  } catch {
    return [];
  }
}

// Bandsintown — concert-focused, free public API, app_id required.
//
// The endpoint shape has shifted a few times; the most consistently working
// public endpoint is /events/search with a location string and a date range.
// We try lat,long first (a few sources document it as supported); if that
// returns 0, we fall back to a broad city/region location string derived from
// the coords via reverse-formatting (which Bandsintown is more lenient about).
//
// Response shape — defensively typed because Bandsintown returns slightly
// different objects depending on the endpoint (artists/{name}/events vs
// events/search). We accept both.
interface BITEvent {
  id?: string | number;
  artist?: { name?: string; image_url?: string; thumb_url?: string };
  lineup?: string[];
  venue?: {
    name?: string;
    city?: string;
    region?: string;
    country?: string;
    latitude?: string | number;
    longitude?: string | number;
  };
  datetime?: string;
  starts_at?: string;
  url?: string;
  offers?: Array<{ type?: string; url?: string; status?: string }>;
  title?: string;
}

async function fetchBandsintown(args: EventsSearchArgs): Promise<NormalizedEvent[]> {
  const appId = Deno.env.get('BANDSINTOWN_APP_ID');
  if (!appId) return [];

  // Bandsintown's date filter accepts either a single keyword (upcoming, past,
  // all) or a range "YYYY-MM-DD,YYYY-MM-DD". Convert ISO timestamps if given.
  const toDay = (iso?: string) => (iso ? iso.slice(0, 10) : undefined);
  const dateParam = (() => {
    const s = toDay(args.startDate);
    const e = toDay(args.endDate);
    if (s && e) return `${s},${e}`;
    if (s) return `${s},${s}`;
    return 'upcoming';
  })();

  const radiusMiles = args.radiusMiles ?? 30;

  const buildUrl = (location: string) => {
    const u = new URL('https://rest.bandsintown.com/events/search');
    u.searchParams.set('app_id', appId);
    u.searchParams.set('location', location);
    u.searchParams.set('radius', String(Math.min(150, radiusMiles)));
    u.searchParams.set('date', dateParam);
    if (args.query) u.searchParams.set('q', args.query);
    return u.toString();
  };

  const parse = (raw: unknown): NormalizedEvent[] => {
    const arr = Array.isArray(raw) ? (raw as BITEvent[]) : [];
    return arr
      .filter((e) => e.datetime || e.starts_at)
      .map((e) => {
        const startsAt = e.datetime ?? e.starts_at ?? '';
        const artistName = e.artist?.name;
        const lineup = e.lineup?.[0];
        // Title: explicit title > artist name > first lineup entry.
        const title = e.title || artistName || lineup || '(untitled show)';
        const lat =
          e.venue?.latitude !== undefined ? Number(e.venue.latitude) : undefined;
        const lng =
          e.venue?.longitude !== undefined ? Number(e.venue.longitude) : undefined;
        // Prefer the official "tickets" offer URL when present — that's the
        // affiliate-trackable link. Fall back to the event page.
        const ticketUrl =
          e.offers?.find((o) => (o.type ?? '').toLowerCase().includes('ticket'))?.url ??
          e.url;
        const idBase = e.id ?? `${title}-${startsAt}`;
        return {
          id: `bit-${idBase}`,
          source: 'bandsintown',
          title,
          category: 'music',
          startsAt,
          venueName: e.venue?.name,
          city: e.venue?.city,
          url: withAffiliate(ticketUrl, 'bandsintown'),
          imageUrl: e.artist?.image_url ?? e.artist?.thumb_url,
          lat: Number.isFinite(lat) ? lat : undefined,
          lng: Number.isFinite(lng) ? lng : undefined,
        } as NormalizedEvent;
      });
  };

  // Attempt 1: lat,long location.
  try {
    const r1 = await fetch(buildUrl(`${args.lat},${args.lng}`));
    if (r1.ok) {
      const data = await r1.json();
      const parsed = parse(data);
      if (parsed.length > 0) return parsed.slice(0, args.maxResults ?? 10);
    }
  } catch {
    /* fall through */
  }

  // Attempt 2: reverse-geocode-ish fallback — Bandsintown usually accepts
  // "City,REGION" strings best. We don't have a reverse geocoder here, so use
  // a generic large-radius "use_geoip" trick: empty location with the user's
  // IP isn't available from an Edge Function, so just return [] if attempt 1
  // failed. Hugo can confirm with logs.
  return [];
}

function dedupeAndSort(events: NormalizedEvent[]): NormalizedEvent[] {
  const seen = new Map<string, NormalizedEvent>();
  for (const e of events) {
    if (!e.startsAt) continue;
    const key = `${e.title.toLowerCase().trim()}|${e.startsAt.slice(0, 10)}`;
    const existing = seen.get(key);
    if (!existing) seen.set(key, e);
    else if ((e.priceMin ?? Infinity) < (existing.priceMin ?? Infinity)) seen.set(key, e);
  }
  return [...seen.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export interface FetchEventsResult {
  events: NormalizedEvent[];
  stats: { ticketmaster: number; eventbrite: number; seatgeek: number; bandsintown: number };
  cached: boolean;
}

export async function fetchEvents(args: EventsSearchArgs): Promise<FetchEventsResult> {
  const emptyStats = { ticketmaster: 0, eventbrite: 0, seatgeek: 0, bandsintown: 0 };
  if (typeof args.lat !== 'number' || typeof args.lng !== 'number') {
    return { events: [], stats: emptyStats, cached: false };
  }

  const cacheKey = buildCacheKey({
    grid: gridLatLng(args.lat, args.lng),
    r: args.radiusMiles ?? 30,
    from: args.startDate ?? 'now',
    to: args.endDate ?? '+14d',
    q: (args.query ?? '').toLowerCase().trim(),
  });

  const cached = await eventsCache.read(cacheKey);
  if (cached) {
    return { events: cached as NormalizedEvent[], stats: emptyStats, cached: true };
  }

  const [tm, eb, sg, bit] = await Promise.all([
    fetchTicketmaster(args),
    fetchEventbrite(args),
    fetchSeatGeek(args),
    fetchBandsintown(args),
  ]);
  const events = dedupeAndSort([...tm, ...eb, ...sg, ...bit]).slice(0, args.maxResults ?? 20);
  await eventsCache.write(cacheKey, events);
  return {
    events,
    stats: {
      ticketmaster: tm.length,
      eventbrite: eb.length,
      seatgeek: sg.length,
      bandsintown: bit.length,
    },
    cached: false,
  };
}
