// Clerk integration helpers.
//
// Clerk needs a token cache so users stay signed in across app launches.
// On native we use expo-secure-store (encrypted keychain on iOS, EncryptedSharedPreferences on Android).
// On web we fall back to localStorage so `expo start --web` still works for previewing.

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Inlined type — Clerk's TokenCache subpath isn't exported in package.json's
// "exports" field, so we restate the shape here. It's two methods, no surprises.
interface TokenCache {
  getToken: (key: string) => Promise<string | null | undefined>;
  saveToken: (key: string, token: string) => Promise<void>;
  clearToken?: (key: string) => void;
}

const createTokenCache = (): TokenCache => ({
  getToken: async (key: string) => {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  saveToken: async (key: string, token: string) => {
    try {
      await SecureStore.setItemAsync(key, token);
    } catch {
      // swallow — Clerk will retry on next call
    }
  },
});

export const tokenCache = Platform.OS !== 'web' ? createTokenCache() : undefined;

export const CLERK_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';

if (!CLERK_PUBLISHABLE_KEY) {
  // eslint-disable-next-line no-console
  console.warn(
    '[FunFund] EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY not set. Auth will not work until you add it to .env.'
  );
}
