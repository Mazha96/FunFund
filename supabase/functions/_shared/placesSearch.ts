// Core Google Places fetching — used by both the HTTP endpoint
// (places-search/index.ts) and called in-process from suggest-activities.
//
// Calling this directly avoids the HTTP-between-Edge-Functions path, which
// has known issues with body-forwarding through Supabase's gateway when
// authorization + apikey headers are both set.

import { buildCacheKey, gridLatLng, placesCache } from './cache.ts';

declare const Deno: { env: { get(k: string): string | undefined } };

export interface PlacesSearchArgs {
  query: string;
  lat: number;
  lng: number;
  radiusMeters?: number;
  maxResults?: number;
}

export interface NormalizedPlace {
  id: string;
  name: string;
  category: string;
  categoryDisplay?: string;
  rating?: number;
  ratingCount?: number;
  priceLevel?: number;
  address?: string;
  lat: number;
  lng: number;
  websiteUrl?: string;
  googleMapsUrl?: string;
  phoneNumber?: string;
  description?: string;
  hoursToday?: string;
  source: 'google';
}

const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.primaryType',
  'places.primaryTypeDisplayName',
  'places.editorialSummary',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.internationalPhoneNumber',
  'places.regularOpeningHours',
  'places.currentOpeningHours',
].join(',');

const PRICE_LEVEL_MAP: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

interface GooglePlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  primaryType?: string;
  primaryTypeDisplayName?: { text: string };
  editorialSummary?: { text: string };
  websiteUri?: string;
  googleMapsUri?: string;
  internationalPhoneNumber?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  currentOpeningHours?: { weekdayDescriptions?: string[]; openNow?: boolean };
}

function todayHours(p: GooglePlace): string | undefined {
  const todayIdx = new Date().getDay();
  const adj = todayIdx === 0 ? 6 : todayIdx - 1;
  const desc =
    p.currentOpeningHours?.weekdayDescriptions?.[adj] ??
    p.regularOpeningHours?.weekdayDescriptions?.[adj];
  if (!desc) return undefined;
  return desc.split(': ').slice(1).join(': ');
}

function normalize(places: GooglePlace[]): NormalizedPlace[] {
  return places.map((p) => ({
    id: p.id,
    name: p.displayName?.text ?? '(unknown)',
    category: p.primaryType ?? 'other',
    categoryDisplay: p.primaryTypeDisplayName?.text,
    rating: p.rating,
    ratingCount: p.userRatingCount,
    priceLevel: p.priceLevel ? PRICE_LEVEL_MAP[p.priceLevel] : undefined,
    address: p.formattedAddress,
    lat: p.location?.latitude ?? 0,
    lng: p.location?.longitude ?? 0,
    websiteUrl: p.websiteUri,
    googleMapsUrl: p.googleMapsUri,
    phoneNumber: p.internationalPhoneNumber,
    description: p.editorialSummary?.text,
    hoursToday: todayHours(p),
    source: 'google',
  }));
}

/**
 * Fetch places matching `query` near (lat,lng). Reads cache first, calls
 * Google on miss. Returns normalized places or [] on any error.
 */
export async function fetchPlaces(args: PlacesSearchArgs): Promise<NormalizedPlace[]> {
  if (!args.query || typeof args.lat !== 'number' || typeof args.lng !== 'number') {
    return [];
  }
  const radiusMeters = args.radiusMeters ?? 10000;
  const maxResults = Math.min(20, args.maxResults ?? 10);

  const cacheKey = buildCacheKey({
    src: 'google',
    q: args.query.toLowerCase().trim(),
    grid: gridLatLng(args.lat, args.lng),
    r: radiusMeters,
  });

  const cached = await placesCache.read(cacheKey);
  if (cached) return cached as NormalizedPlace[];

  const apiKey = Deno.env.get('GOOGLE_PLACES_API_KEY');
  if (!apiKey) return [];

  try {
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: args.query,
        maxResultCount: maxResults,
        locationBias: {
          circle: {
            center: { latitude: args.lat, longitude: args.lng },
            radius: radiusMeters,
          },
        },
      }),
    });
    if (!r.ok) {
      // eslint-disable-next-line no-console
      console.warn('[fetchPlaces] Google API', r.status, (await r.text()).slice(0, 200));
      return [];
    }
    const data = (await r.json()) as { places?: GooglePlace[] };
    const places = normalize(data.places ?? []);
    await placesCache.write(cacheKey, places);
    return places;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[fetchPlaces] threw:', e instanceof Error ? e.message : String(e));
    return [];
  }
}
