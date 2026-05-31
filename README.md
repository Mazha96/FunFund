# FunFund

Give yourself a weekly fun budget. An AI concierge picks things to do that fit your taste and your wallet — no overspending, no decision fatigue.

Cross-platform mobile app: **Expo SDK 54 (React Native) + Clerk auth + Supabase backend + Claude**.

---

## Where we are right now

**Phase 1 (shipped)** — local-only mock app. Onboarding, picks, history, settings all working with hardcoded sample suggestions.

**Phase 2A (shipped)** — Clerk auth, Supabase schema with RLS keyed off Clerk JWTs, expanded schema for caching + rate limiting, Edge Function skeleton that verifies auth and rate-limits per user.

**Phase 2B (shipped)** — GPS capture via expo-location, real Google Places Text Search, Ticketmaster + Eventbrite + SeatGeek aggregation in a single events-search Edge Function, suggest-activities now feeds Claude real venue + event context, dedicated Search tab for free-form queries, affiliate ID scaffolding on every booking URL.

**Phase 2C (next)** — production-grade rate-limit dashboards, cache TTL tuning, API quota alerts, sync user state (budget, prefs, history) from AsyncStorage to Supabase so it follows you across devices.

**Phase 3 (later)** — Stripe Link + SPTs for auto-booking + payment, freemium subscription tier.

---

## Quickstart for local dev

```bash
cd FunFund
npm install
npm run start
```

Scan the QR with Expo Go on your phone (iOS Camera scans it directly; Android opens Expo Go's "Scan QR" button). The app boots in mock mode if env vars aren't set.

To get past the sign-in screen, fill in `.env` (see below). Without Clerk env vars the sign-in screen still renders but won't authenticate.

---

## Setup checklist (one-time)

### 1. Clerk

Create an app at clerk.com:
1. Project name: FunFund.
2. Authentication strategies: turn on **Email** with **Email verification code** (the 6-digit kind). Turn off Username and Password if you want a passwordless flow.
3. Copy `Publishable Key` → `.env` as `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.
4. Copy `Secret Key` → save it somewhere; you'll add it to Supabase secrets in step 4.
5. Note the **JWKS URL** for your Clerk instance (Settings → API Keys → Show JWT public key). You'll need it for step 3.

### 2. Supabase

1. Create a project at supabase.com.
2. SQL editor → paste `supabase/schema.sql` → Run.
3. Project Settings → API → copy:
   - Project URL → `.env` as `EXPO_PUBLIC_SUPABASE_URL`
   - `anon` key → `.env` as `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → save for step 4 (used by Edge Functions only).

### 3. Wire Clerk → Supabase (Third-Party Auth)

In the Supabase dashboard:
1. Project Settings → **Authentication** → **Third Party Auth** → **Add provider** → **Clerk**.
2. Enter your Clerk **Frontend API URL** (looks like `https://something-something-12.clerk.accounts.dev` for dev, or your custom domain for prod).
3. Save. Supabase will now accept Clerk JWTs and `auth.jwt() ->> 'sub'` will resolve to the Clerk user ID inside RLS.

### 4. Provider sign-ups (Phase 2B)

Sign up for each, then push the keys via `supabase secrets set` (never put them in `.env` — they live server-side).

| Provider          | Sign up at                                          | Free tier                | Secret name                |
|-------------------|------------------------------------------------------|--------------------------|----------------------------|
| Google Places     | console.cloud.google.com (enable Places API New)     | ~2,800 calls/mo          | `GOOGLE_PLACES_API_KEY`    |
| Ticketmaster      | developer.ticketmaster.com                           | 5,000 calls/day          | `TICKETMASTER_API_KEY`     |
| Eventbrite        | eventbrite.com → Account → Developer Links → API Keys| Generous, no public cap  | `EVENTBRITE_PRIVATE_TOKEN` |
| SeatGeek          | seatgeek.com/account/develop                         | Generous, no public cap  | `SEATGEEK_CLIENT_ID`       |
| Anthropic         | console.anthropic.com                                | Pay-as-you-go            | `ANTHROPIC_API_KEY`        |
| Clerk             | clerk.com                                            | 10K MAUs free            | `CLERK_SECRET_KEY`         |

```bash
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase secrets set CLERK_SECRET_KEY=sk_test_...
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
supabase secrets set GOOGLE_PLACES_API_KEY=AIza...
supabase secrets set TICKETMASTER_API_KEY=...
supabase secrets set EVENTBRITE_PRIVATE_TOKEN=...
supabase secrets set SEATGEEK_CLIENT_ID=...
```

### 4a. Affiliate programs (optional — but this is the monetization path)

Every booking URL in events-search gets an affiliate ID appended automatically if the corresponding secret is set. Sign up, drop the IDs in, you start earning commission on bookings without changing a single user-visible thing.

| Program            | Sign up at                                                    | Pays               | Secret name                  |
|--------------------|---------------------------------------------------------------|--------------------|------------------------------|
| Eventbrite Affiliate | eventbrite.com/l/affiliate-program                          | 5% per ticket sold | `EVENTBRITE_AFFILIATE_ID`    |
| Ticketmaster (via Impact Radius) | impact.com → search "Ticketmaster"               | varies by category | `TICKETMASTER_AFFILIATE_ID`  |
| SeatGeek Affiliate | partners.seatgeek.com                                        | $5–$15 per sale    | `SEATGEEK_AFFILIATE_ID`      |

Then deploy the Edge Functions:

```bash
supabase functions deploy suggest-activities
supabase functions deploy places-search
supabase functions deploy events-search
```

(JWT verification on Clerk-authed Edge Functions is handled by our own `_shared/auth.ts`, not Supabase Auth, so deploy with default flags.)

### 5. Run it

```bash
npm run start
```

Sign up with your email → enter the 6-digit code → land on onboarding → set budget → pick prefs → land on Picks.

---

## Project layout

```
FunFund/
├── app/                          # expo-router file-based routes
│   ├── _layout.tsx               # ClerkProvider + safe area + status bar
│   ├── index.tsx                 # auth-state router (signed-in / onboarded check)
│   ├── (auth)/                   # sign-in, sign-up
│   ├── (onboarding)/             # welcome → budget → preferences
│   └── (tabs)/                   # picks · history · settings
├── src/
│   ├── lib/
│   │   ├── auth.ts               # Clerk token cache (expo-secure-store)
│   │   ├── supabase.ts           # useSupabase() hook bound to Clerk session
│   │   ├── claude.ts             # client wrapper for suggest-activities
│   │   └── budget.ts             # pure budget math
│   ├── stores/useStore.ts        # Zustand + AsyncStorage
│   ├── components/               # BudgetHeader, SuggestionCard, etc.
│   ├── theme/colors.ts
│   └── types/index.ts
└── supabase/
    ├── schema.sql                # Clerk-keyed tables + cache + rate_limits
    └── functions/
        ├── _shared/              # auth, cache, rateLimit utils
        ├── suggest-activities/
        ├── places-search/        # stub → Phase 2B fills in Google Places
        └── events-search/        # stub → Phase 2B fills in TM + EB + SG
```

---

## Architecture

```
Phone (Expo)
  ├─ Clerk SDK (login, sessions, JWT in keychain)
  └─ Supabase JS (every call carries Clerk JWT)
        │
        ▼
Supabase Edge Functions
  ├─ Verify Clerk JWT (_shared/auth.ts)
  ├─ Rate-limit per user (_shared/rateLimit.ts)
  ├─ Read Postgres cache (_shared/cache.ts)
  ├─ On miss: call third-party API
  └─ Return normalized response
        │
        ▼
Third-party APIs (keys never on phone)
  ├─ Google Places (Phase 2B)
  ├─ Ticketmaster, Eventbrite, SeatGeek (Phase 2B)
  └─ Anthropic Claude
```

The app NEVER talks directly to Google, Ticketmaster, Eventbrite, SeatGeek, or Anthropic. Every API key lives only in Supabase Edge Function secrets.

---

## Free-tier guardrails

Free-tier-only design lives or dies on caching. Defaults:

| Resource          | TTL       | Where       |
|-------------------|-----------|-------------|
| Google Places     | 7 days    | `places_cache` |
| Ticketmaster etc. | 24 hours  | `events_cache` |
| Anthropic         | none      | (on per-call basis) |

Per-user daily rate limits (tweak in `_shared/rateLimit.ts`):

| Action               | Limit         |
|----------------------|---------------|
| `suggest-activities` | 30 / day      |
| `places-search`      | 60 / day      |
| `events-search`      | 30 / day      |

A user hitting rate limits gets a `429` with a `retry-after` header and a friendly UI message.

---

## Troubleshooting

**`Error: ENOENT ... assets`** — make sure the `assets/` folder exists with at least the `.gitkeep` file.

**Sign-in screen says "Email sign-in not configured"** — Clerk → User & Authentication → Email, Phone, Username → enable **Email verification code**.

**Edge Function returns 401** — Clerk Third-Party Auth provider isn't set up in Supabase, or `CLERK_SECRET_KEY` secret isn't set.

**Dependency version mismatch warnings on `expo install --check`** — run `npx expo install --fix`.

**`The required package "expo-asset" cannot be found`** — re-run `npm install`. The current `package.json` lists every Expo module explicitly.
