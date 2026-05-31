import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { BudgetHeader } from '@/components/BudgetHeader';
import { SuggestionCard } from '@/components/SuggestionCard';
import { useStore } from '@/stores/useStore';
import { suggestActivities } from '@/lib/claude';
import { useSupabase } from '@/lib/supabase';
import { useLocation } from '@/lib/location';
import { remaining } from '@/lib/budget';
import { DetailSheet, type DetailItem } from '@/components/DetailSheet';
import { PriceEntryModal } from '@/components/PriceEntryModal';
import type { Activity, Suggestion } from '@/types';

export default function PicksScreen() {
  const budget = useStore((s) => s.budget);
  const preferences = useStore((s) => s.preferences);
  const logActivity = useStore((s) => s.logActivity);
  const supabase = useSupabase();
  const { coords: location, status: locationStatus } = useLocation();

  const [picks, setPicks] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailItem | null>(null);
  const [priceModalFor, setPriceModalFor] = useState<Suggestion | null>(null);
  // Names/IDs of picks shown in this session — sent back as excludeIds so
  // refresh always returns new options (the algorithm filters them out).
  const recentlyShown = useRef<string[]>([]);

  const fetchPicks = useCallback(async () => {
    if (!budget || !preferences) return;
    setLoading(true);
    setError(null);
    // eslint-disable-next-line no-console
    console.log('[Picks] fetching with:', {
      hasLocation: !!location,
      lat: location?.lat,
      lng: location?.lng,
      locationStatus,
      remaining: remaining(budget),
      interests: preferences.interests,
      radiusMiles: preferences.radiusMiles,
      excludeCount: recentlyShown.current.length,
    });
    try {
      const next = await suggestActivities(
        {
          budget,
          preferences,
          remaining: remaining(budget),
          count: 6,
          location: location ?? undefined,
          excludeIds: recentlyShown.current.slice(-30),
        },
        supabase
      );
      // eslint-disable-next-line no-console
      console.log('[Picks] response: got', next.length, 'suggestions', next.map((s) => s.title));
      for (const s of next) recentlyShown.current.push(s.title.toLowerCase());
      setPicks(next);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load picks.');
    } finally {
      setLoading(false);
    }
  }, [budget, preferences, supabase, location, locationStatus]);

  // Keep latest fetchPicks reachable from the mount-once effect without
  // re-firing when supabase/location refs change (which they do constantly
  // due to Clerk session updates and would cause an infinite refetch loop).
  const fetchRef = useRef(fetchPicks);
  fetchRef.current = fetchPicks;

  // Fetch once on mount, but WAIT for location to resolve first. Without
  // location the Edge Function gets no lat/lng → no nearby venues → empty
  // suggestions. We allow either 'granted' (we have coords) or 'denied' /
  // 'error' (we'll fetch without coords and the function will use prefs only).
  const didInitialFetch = useRef(false);
  useEffect(() => {
    if (didInitialFetch.current) return;
    if (!budget || !preferences) return;
    if (locationStatus === 'idle' || locationStatus === 'requesting') return;
    didInitialFetch.current = true;
    fetchRef.current();
  }, [budget, preferences, locationStatus]);

  if (!budget || !preferences) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.empty}>Set up your budget and preferences to get started.</Text>
      </SafeAreaView>
    );
  }

  const completeSuggestion = (s: Suggestion, cost: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    logActivity({
      id: s.id + '-' + Date.now(),
      title: s.title,
      category: s.category,
      cost,
      occurredAt: new Date().toISOString(),
      status: 'completed',
    });
    setPicks((current) => current.filter((c) => c.id !== s.id));
  };

  const onBook = (s: Suggestion) => {
    // Prompt for price if we don't have one yet — keeps the budget honest.
    if (!s.estimatedCost || s.estimatedCost <= 0) {
      setPriceModalFor(s);
      return;
    }
    completeSuggestion(s, s.estimatedCost);
  };

  const onSkip = (s: Suggestion) => {
    Haptics.selectionAsync();
    setPicks((current) => current.filter((c) => c.id !== s.id));
  };

  const onOpenDetail = (s: Suggestion) => {
    setDetail({
      kind: 'suggestion',
      title: s.title,
      category: s.category,
      estimatedCost: s.estimatedCost,
      priceLevel: s.priceLevel,
      priceMax: s.priceMax,
      durationMinutes: s.durationMinutes,
      vibe: s.vibe,
      why: s.why,
      externalUrl: s.bookingUrl,
      source: s.source,
    });
  };

  const onAddToPlans = (item: DetailItem) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const activity: Activity = {
      id: `plan-${Date.now()}`,
      title: item.title,
      category: item.category as Activity['category'] ?? 'other',
      cost: item.estimatedCost ?? 0,
      occurredAt: item.startsAt ?? new Date().toISOString(),
      status: 'planned',
    };
    logActivity(activity);
  };

  const left = remaining(budget);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        refreshControl={
          <RefreshControl
            tintColor={colors.accent}
            refreshing={loading}
            onRefresh={fetchPicks}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.eyebrow}>Picks for you</Text>
            <Text style={styles.heading}>What's it gonna be?</Text>
          </View>
        </View>

        <BudgetHeader budget={budget} />

        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {loading && picks.length === 0 ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.loadingText}>Finding things to do…</Text>
          </View>
        ) : picks.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>You're all caught up</Text>
            <Text style={styles.empty}>Pull to refresh for a new batch.</Text>
            <Pressable style={styles.refreshBtn} onPress={fetchPicks}>
              <Text style={styles.refreshText}>Get more picks</Text>
            </Pressable>
          </View>
        ) : (
          picks.map((s) => (
            <Pressable key={s.id} onPress={() => onOpenDetail(s)}>
              <SuggestionCard
                suggestion={s}
                affordable={s.estimatedCost <= left}
                onBook={() => onBook(s)}
                onSkip={() => onSkip(s)}
              />
            </Pressable>
          ))
        )}
      </ScrollView>

      <DetailSheet item={detail} onClose={() => setDetail(null)} onAddToPlans={onAddToPlans} />
      <PriceEntryModal
        visible={priceModalFor !== null}
        activityTitle={priceModalFor?.title}
        onCancel={() => setPriceModalFor(null)}
        onSubmit={(cost) => {
          if (priceModalFor) completeSuggestion(priceModalFor, cost);
          setPriceModalFor(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  headerRow: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  eyebrow: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 1.4 },
  heading: { ...typography.display, fontSize: 28, marginTop: spacing.xs },
  loading: { padding: spacing.xxl, alignItems: 'center', gap: spacing.md },
  loadingText: { ...typography.caption },
  empty: { ...typography.caption, textAlign: 'center', marginTop: spacing.sm },
  emptyBox: { padding: spacing.xxl, alignItems: 'center' },
  emptyTitle: { ...typography.title, marginBottom: spacing.xs },
  refreshBtn: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  refreshText: { color: colors.bg, fontWeight: '700' },
  errorBox: {
    backgroundColor: colors.surface,
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  errorText: { color: colors.danger },
});
