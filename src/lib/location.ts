// useLocation — wraps expo-location into a React-friendly hook.
//
// Behavior:
//   - On first mount, asks for foreground permission.
//   - If granted, fetches a single coarse position (low accuracy is fine for
//     "what's nearby" — it's faster, cheaper on battery, and we cache for the
//     session).
//   - Returns { coords, status, error, refresh }.
//
// The point isn't precision — it's "what city block is this user in", which
// gets cached server-side at a 0.01° grid (≈1km) anyway.

import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';

export interface Coords {
  lat: number;
  lng: number;
}

export type LocationStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'error';

export interface UseLocationResult {
  coords: Coords | null;
  status: LocationStatus;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useLocation(): UseLocationResult {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [status, setStatus] = useState<LocationStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const fetchPosition = useCallback(async () => {
    setStatus('requesting');
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setStatus('denied');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setStatus('granted');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not get location');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void fetchPosition();
  }, [fetchPosition]);

  return { coords, status, error, refresh: fetchPosition };
}
