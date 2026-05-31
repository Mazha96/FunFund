// Supabase client wired to use Clerk session tokens.
//
// In v1 we used Supabase Auth. In v2 Clerk owns identity, and Supabase verifies
// Clerk's JWT via the "Third-Party Auth" feature you enable in the Supabase
// dashboard (Project Settings → Authentication → Third Party Auth → Clerk).
//
// Once that's set up, every request the app makes through this client carries
// the Clerk session token, and Supabase RLS policies see `auth.jwt() ->> 'sub'`
// as the Clerk user ID (e.g. "user_2abc...").

import 'react-native-url-polyfill/auto';
import { useAuth } from '@clerk/clerk-expo';
import { useMemo } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  // eslint-disable-next-line no-console
  console.warn(
    '[FunFund] Supabase env vars are not set. The app will run in local-only mode.\n' +
      'Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env.'
  );
}

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Hook that returns a Supabase client bound to the current Clerk session.
 * Use this inside React components/screens.
 *
 * Usage:
 *   const supabase = useSupabase();
 *   await supabase.from('budgets').select('*');
 */
export function useSupabase(): SupabaseClient {
  const { getToken } = useAuth();

  return useMemo(() => {
    return createClient(
      supabaseUrl || 'https://placeholder.supabase.co',
      supabaseAnonKey || 'placeholder',
      {
        // The accessToken hook lets Supabase pick up Clerk's session token
        // on every request without us threading auth state by hand.
        accessToken: async () => (await getToken()) ?? null,
        auth: {
          // We're not using Supabase Auth — Clerk owns sessions.
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );
  }, [getToken]);
}

/**
 * Anonymous Supabase client for cases that genuinely don't need a user
 * (e.g., a public health-check). Most of the app should use useSupabase().
 */
export const supabaseAnon = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder',
  {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }
);
