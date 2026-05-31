-- FunFund — Supabase schema (v0.2 — Clerk auth + caching + rate limits)
-- Run this in the Supabase SQL editor on a fresh project, or:
--   supabase db push
--
-- Auth model: Clerk owns identity. Supabase verifies Clerk JWTs via Third
-- Party Auth (enable in dashboard: Project Settings → Authentication → Third
-- Party Auth → Add Clerk). After that, `auth.jwt() ->> 'sub'` returns the
-- Clerk user id (e.g. "user_2abc...") inside RLS policies.
--
-- Note: user_id columns are TEXT (Clerk IDs aren't UUIDs).

-- ─────────────────────────────────────────────────────────────────────────────
-- profiles — one row per user, source of truth for "have they onboarded?"
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  user_id text primary key,
  display_name text,
  city text,
  onboarded_at timestamptz,
  created_at timestamptz default now() not null
);

alter table public.profiles enable row level security;

create policy "users read own profile"
  on public.profiles for select
  using (user_id = (auth.jwt() ->> 'sub'));

create policy "users insert own profile"
  on public.profiles for insert
  with check (user_id = (auth.jwt() ->> 'sub'));

create policy "users update own profile"
  on public.profiles for update
  using (user_id = (auth.jwt() ->> 'sub'))
  with check (user_id = (auth.jwt() ->> 'sub'));

-- ─────────────────────────────────────────────────────────────────────────────
-- budgets — one active budget per user (user_id is the natural primary key)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.budgets (
  user_id text primary key,
  amount numeric(10,2) not null check (amount >= 0),
  period text not null check (period in ('weekly','monthly')),
  rollover text not null check (rollover in ('reset','rollover')),
  currency text not null default 'USD',
  started_at timestamptz not null default now(),
  spent numeric(10,2) not null default 0 check (spent >= 0),
  updated_at timestamptz default now() not null
);

alter table public.budgets enable row level security;

create policy "users access own budgets"
  on public.budgets for all
  using (user_id = (auth.jwt() ->> 'sub'))
  with check (user_id = (auth.jwt() ->> 'sub'));

-- ─────────────────────────────────────────────────────────────────────────────
-- preferences (1 row per user)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.preferences (
  user_id text primary key,
  interests text[] not null default '{}',
  dislikes text[] not null default '{}',
  free_windows text[] not null default '{}',
  city text,
  radius_miles int not null default 20,
  vibe text check (vibe in ('chill','social','active','mixed')),
  updated_at timestamptz default now() not null
);

alter table public.preferences enable row level security;

create policy "users access own preferences"
  on public.preferences for all
  using (user_id = (auth.jwt() ->> 'sub'))
  with check (user_id = (auth.jwt() ->> 'sub'));

-- ─────────────────────────────────────────────────────────────────────────────
-- activities (history)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  title text not null,
  category text not null,
  cost numeric(10,2) not null check (cost >= 0),
  occurred_at timestamptz not null,
  status text not null check (status in ('planned','completed','cancelled')),
  rating int check (rating between 1 and 5),
  notes text,
  created_at timestamptz default now() not null
);

create index if not exists activities_user_idx on public.activities(user_id);
create index if not exists activities_occurred_idx on public.activities(occurred_at desc);

alter table public.activities enable row level security;

create policy "users access own activities"
  on public.activities for all
  using (user_id = (auth.jwt() ->> 'sub'))
  with check (user_id = (auth.jwt() ->> 'sub'));

-- ─────────────────────────────────────────────────────────────────────────────
-- places_cache — Google Places responses, keyed by query+lat/lng grid.
-- Shared across users (places don't change per-user) → no user_id, no RLS.
-- Edge Functions read/write via the service role key, never the anon key.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.places_cache (
  cache_key text primary key,           -- e.g. "ramen|28.54,-81.38|10mi"
  payload jsonb not null,               -- normalized place list
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists places_cache_expires_idx on public.places_cache(expires_at);

alter table public.places_cache enable row level security;
-- No policies: only the service role (Edge Functions) can read/write.

-- ─────────────────────────────────────────────────────────────────────────────
-- events_cache — same idea for Ticketmaster/Eventbrite/SeatGeek
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.events_cache (
  cache_key text primary key,
  payload jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists events_cache_expires_idx on public.events_cache(expires_at);

alter table public.events_cache enable row level security;

-- ─────────────────────────────────────────────────────────────────────────────
-- rate_limits — per-user, per-action sliding-window counter.
-- Each row is one (user, action) bucket. The count resets when window_start
-- ages out of the window.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.rate_limits (
  user_id text not null,
  action text not null,                 -- e.g. 'suggest-activities'
  window_start timestamptz not null default now(),
  count int not null default 0,
  primary key (user_id, action)
);

alter table public.rate_limits enable row level security;
-- Service role only.

-- Helper function: increments and returns current count + window age. Edge
-- Functions call this to decide whether to allow the request.
create or replace function public.touch_rate_limit(
  p_user_id text,
  p_action text,
  p_window_seconds int
)
returns table (count int, window_started_at timestamptz)
language plpgsql
security definer
as $$
declare
  v_now timestamptz := now();
  v_started timestamptz;
  v_count int;
begin
  insert into public.rate_limits (user_id, action, window_start, count)
  values (p_user_id, p_action, v_now, 1)
  on conflict (user_id, action) do update
    set count = case
      when public.rate_limits.window_start < v_now - (p_window_seconds || ' seconds')::interval
        then 1
      else public.rate_limits.count + 1
    end,
    window_start = case
      when public.rate_limits.window_start < v_now - (p_window_seconds || ' seconds')::interval
        then v_now
      else public.rate_limits.window_start
    end
  returning public.rate_limits.count, public.rate_limits.window_start
    into v_count, v_started;
  return query select v_count, v_started;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Cleanup: drop expired cache rows nightly via pg_cron (optional)
-- ─────────────────────────────────────────────────────────────────────────────
-- select cron.schedule('cleanup-cache', '0 4 * * *', $$
--   delete from public.places_cache where expires_at < now();
--   delete from public.events_cache where expires_at < now();
-- $$);
