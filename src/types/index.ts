// Shared domain types

export type BudgetPeriod = 'weekly' | 'monthly';
export type RolloverPolicy = 'rollover' | 'reset';

export interface Budget {
  id?: string;
  amount: number; // total per period in user's currency
  period: BudgetPeriod;
  rollover: RolloverPolicy;
  currency: string; // ISO 4217, e.g. 'USD'
  startedAt: string; // ISO date
  spent: number; // accumulated this period
}

export interface Preferences {
  interests: string[]; // e.g. ['ramen', 'escape rooms', 'theme parks']
  dislikes: string[]; // e.g. ['bars', 'clubs']
  radiusMiles: number; // search radius
  city?: string;
  freeWindows: string[]; // e.g. ['Saturday afternoon', 'Friday evening']
  vibe?: 'chill' | 'social' | 'active' | 'mixed';
}

export type SuggestionCategory =
  | 'food'
  | 'experience'
  | 'event'
  | 'gaming'
  | 'outdoors'
  | 'other';

export interface Suggestion {
  id: string;
  title: string;
  category: SuggestionCategory;
  /** Set only when we have a real numeric price (e.g. event ticket priceMin). 0 means "unknown — ask the user when they log it". */
  estimatedCost: number;
  /** Google's $-tier (1–4) for places without an absolute price. */
  priceLevel?: number;
  /** Upper end of an event price range, when known. Triggers "$X – $Y" display. */
  priceMax?: number;
  durationMinutes: number;
  vibe: string;
  why: string;
  travelMinutes?: number;
  bookingUrl?: string;
  source?: string;
}

export type ActivityStatus = 'planned' | 'completed' | 'cancelled';

export interface Activity {
  id: string;
  title: string;
  category: SuggestionCategory;
  cost: number;
  occurredAt: string; // ISO date
  status: ActivityStatus;
  rating?: 1 | 2 | 3 | 4 | 5;
  notes?: string;
}
