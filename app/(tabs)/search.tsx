import { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  TouchableWithoutFeedback,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { useSupabase } from '@/lib/supabase';
import { useLocation } from '@/lib/location';
import { useStore } from '@/stores/useStore';
import { DetailSheet, type DetailItem } from '@/components/DetailSheet';
import type { Activity, SuggestionCategory } from '@/types';

interface PlaceHit {
  id: string;
  name: string;
  category: string;
  categoryDisplay?: string;
  rating?: number;
  ratingCount?: number;
  priceLevel?: number;
  address?: string;
  websiteUrl?: string;
  googleMapsUrl?: string;
  description?: string;
  hoursToday?: string;
  phoneNumber?: string;
}

interface EventHit {
  id: string;
  source: 'ticketmaster' | 'eventbrite' | 'seatgeek';
  title: string;
  category: string;
  startsAt: string;
  venueName?: string;
  city?: string;
  url?: string;
  priceMin?: number;
  priceMax?: number;
}

export default function SearchScreen() {
  const supabase = useSupabase();
  const { coords, status: locStatus } = useLocation();
  const logActivity = useStore((s) => s.logActivity);

  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [places, setPlaces] = useState<PlaceHit[]>([]);
  const [events, setEvents] = useState<EventHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailItem | null>(null);
  type DateRange = 'anytime' | 'today' | 'weekend' | 'two-weeks' | 'month' | 'custom';
  const [dateRange, setDateRange] = useState<DateRange>('anytime');
  // Custom date — set when the user picks a specific day in the calendar modal.
  // dateWindowFor('custom', customDate) returns a ±3-day window around it.
  const [customDate, setCustomDate] = useState<Date | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const runSearch = useCallback(async () => {
    Keyboard.dismiss();
    if (!coords) {
      setError('Location is required to search nearby.');
      return;
    }
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    const window = dateWindowFor(dateRange, customDate);
    try {
      const [pRes, eRes] = await Promise.all([
        supabase.functions.invoke('places-search', {
          body: {
            query: query.trim(),
            lat: coords.lat,
            lng: coords.lng,
            radiusMeters: 16000,
            maxResults: 12,
          },
        }),
        supabase.functions.invoke('events-search', {
          body: {
            lat: coords.lat,
            lng: coords.lng,
            radiusMiles: 30,
            query: query.trim(),
            maxResults: 12,
            startDate: window.start,
            endDate: window.end,
          },
        }),
      ]);
      const pData = pRes.data as { places?: PlaceHit[] } | null;
      const eData = eRes.data as { events?: EventHit[] } | null;
      setPlaces(pData?.places ?? []);
      setEvents(eData?.events ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  }, [coords, query, supabase, dateRange, customDate]);

  const onAddToPlans = useCallback(
    (item: DetailItem) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // Use real prices only. If we don't know the cost, leave it 0 — the
      // PriceEntryModal will pop when the user marks it done so they enter
      // the actual amount they spent.
      const cost = item.estimatedCost ?? estimateFromPriceLevel(item.priceLevel) ?? 0;
      const activity: Activity = {
        id: `plan-${Date.now()}`,
        title: item.title,
        category: mapCategoryToType(item.category),
        cost,
        // For places (no startsAt), use a far-future sentinel so Plans groups
        // them as "Possible options" rather than "Overdue". Real events keep
        // their actual date.
        occurredAt: item.startsAt ?? FAR_FUTURE,
        status: 'planned',
        notes: item.address ?? item.venueName,
      };
      logActivity(activity);
    },
    [logActivity]
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Search</Text>
          <Text style={styles.heading}>Find something specific</Text>
        </View>

        <View style={styles.searchRow}>
          <Ionicons name="search" size={20} color={colors.textMuted} style={{ marginLeft: spacing.md }} />
          <TextInput
            style={styles.input}
            placeholder="ramen, concerts saturday, escape rooms…"
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={runSearch}
            returnKeyType="search"
            autoCapitalize="none"
            editable={!busy}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} style={{ padding: spacing.md }}>
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        {/* Date filter row — fixed height so it doesn't squeeze when results
            render below it. Horizontal ScrollView without a height constraint
            otherwise tries to fill available vertical space and clips the chips. */}
        <View style={styles.dateChipsBox}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dateChipsContent}
          >
            {DATE_CHIPS.map((c) => {
              const active = dateRange === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setDateRange(c.id)}
                  style={[styles.dateChip, active && styles.dateChipActive]}
                >
                  <Text style={[styles.dateChipText, active && styles.dateChipTextActive]}>{c.label}</Text>
                </Pressable>
              );
            })}
            {/* Pick-date chip — opens the calendar modal. Shows the chosen
                date as its label once one is selected, so Hugo can see what's
                active at a glance. */}
            <Pressable
              onPress={() => setPickerOpen(true)}
              style={[styles.dateChip, dateRange === 'custom' && styles.dateChipActive]}
            >
              <Ionicons
                name="calendar-outline"
                size={13}
                color={dateRange === 'custom' ? colors.bg : colors.textMuted}
                style={{ marginRight: 4 }}
              />
              <Text style={[styles.dateChipText, dateRange === 'custom' && styles.dateChipTextActive]}>
                {dateRange === 'custom' && customDate
                  ? customDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                  : 'Pick date'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>

        {locStatus === 'denied' && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              Location is off — Search needs it to find things nearby. Enable in iOS Settings → FunFund.
            </Text>
          </View>
        )}

        {error && (
          <View style={[styles.banner, { borderColor: colors.danger }]}>
            <Text style={[styles.bannerText, { color: colors.danger }]}>{error}</Text>
          </View>
        )}

        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: spacing.xxl }}
          >
            {busy ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.loadingText}>Searching nearby…</Text>
              </View>
            ) : places.length === 0 && events.length === 0 ? (
              <EmptyHint hasQuery={query.trim().length > 0} />
            ) : (
              <>
                {places.length > 0 && (
                  <Section title={`Places (${places.length})`}>
                    {places.map((p) => (
                      <PlaceRow key={p.id} place={p} onPress={() => setDetail(placeToDetail(p))} />
                    ))}
                  </Section>
                )}
                {events.length > 0 && (
                  <Section title={`Events (${events.length})`}>
                    {events.map((e) => (
                      <EventRow key={e.id} event={e} onPress={() => setDetail(eventToDetail(e))} />
                    ))}
                  </Section>
                )}
              </>
            )}
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

      <DetailSheet item={detail} onClose={() => setDetail(null)} onAddToPlans={onAddToPlans} />

      <DatePickerModal
        visible={pickerOpen}
        initial={customDate ?? new Date()}
        onCancel={() => setPickerOpen(false)}
        onClear={() => {
          setCustomDate(null);
          setDateRange('anytime');
          setPickerOpen(false);
        }}
        onSelect={(d) => {
          setCustomDate(d);
          setDateRange('custom');
          setPickerOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function dateWindowFor(
  range: 'anytime' | 'today' | 'weekend' | 'two-weeks' | 'month' | 'custom',
  customDate?: Date | null
): { start?: string; end?: string } {
  if (range === 'anytime') return {};
  if (range === 'custom') {
    if (!customDate) return {};
    // ±3-day window around the chosen day. Tight enough to feel "around that
    // date", loose enough that a Friday concert still shows when you picked
    // Saturday — Hugo's planning around days off, not exact dates.
    const start = new Date(customDate);
    start.setDate(start.getDate() - 3);
    start.setHours(0, 0, 0, 0);
    const end = new Date(customDate);
    end.setDate(end.getDate() + 3);
    end.setHours(23, 59, 59, 999);
    return { start: start.toISOString(), end: end.toISOString() };
  }
  const now = new Date();
  const start = new Date(now);
  const end = new Date(now);
  if (range === 'today') {
    end.setHours(23, 59, 59);
  } else if (range === 'weekend') {
    // Next Friday 17:00 to next Sunday 23:59
    const day = now.getDay(); // 0=Sun
    const daysToFri = day <= 5 ? 5 - day : 6;
    start.setDate(now.getDate() + daysToFri);
    start.setHours(17, 0, 0);
    end.setDate(start.getDate() + 2);
    end.setHours(23, 59, 59);
  } else if (range === 'two-weeks') {
    end.setDate(now.getDate() + 14);
  } else {
    end.setDate(now.getDate() + 30);
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

const DATE_CHIPS: Array<{ id: 'anytime' | 'today' | 'weekend' | 'two-weeks' | 'month'; label: string }> = [
  { id: 'anytime', label: 'Anytime' },
  { id: 'today', label: 'Today' },
  { id: 'weekend', label: 'This weekend' },
  { id: 'two-weeks', label: 'Next 2 weeks' },
  { id: 'month', label: 'Next month' },
];

function placeToDetail(p: PlaceHit): DetailItem {
  return {
    kind: 'place',
    title: p.name,
    category: p.category,
    categoryDisplay: p.categoryDisplay,
    rating: p.rating,
    ratingCount: p.ratingCount,
    priceLevel: p.priceLevel,
    address: p.address,
    description: p.description,
    hoursToday: p.hoursToday,
    phoneNumber: p.phoneNumber,
    externalUrl: p.googleMapsUrl ?? p.websiteUrl,
    source: 'Google',
  };
}

function eventToDetail(e: EventHit): DetailItem {
  return {
    kind: 'event',
    title: e.title,
    category: e.category,
    startsAt: e.startsAt,
    venueName: e.venueName,
    city: e.city,
    estimatedCost: e.priceMin,
    priceMax: e.priceMax,
    externalUrl: e.url,
    source: e.source,
  };
}

// Sentinel used for plans that have no committed date — kept ~10 years in the
// future so they always sort after real upcoming dates and never appear "overdue".
const FAR_FUTURE = '2099-12-31T00:00:00.000Z';

function estimateFromPriceLevel(level?: number): number | undefined {
  if (level === undefined) return undefined;
  return [0, 12, 25, 55, 100][level] ?? 25;
}

// Last-resort estimate when neither an explicit price nor a Google price level
// is available. Conservative defaults — user can always edit later.
function estimateFromCategory(category?: string): number {
  if (!category) return 20;
  const c = category.toLowerCase();
  if (c.includes('cafe') || c.includes('coffee') || c.includes('bakery')) return 8;
  if (c.includes('bar') || c.includes('pub')) return 18;
  if (c.includes('restaurant') || c.includes('food')) return 25;
  if (c.includes('arcade') || c.includes('gaming') || c.includes('bowling')) return 25;
  if (c.includes('movie') || c.includes('cinema')) return 16;
  if (c.includes('escape')) return 32;
  if (c.includes('theme') || c.includes('park')) return 60;
  if (c.includes('museum') || c.includes('gallery')) return 18;
  if (c.includes('gym') || c.includes('fitness')) return 15;
  if (c.includes('concert') || c.includes('music') || c.includes('theater') || c.includes('comedy')) return 35;
  return 20;
}

function mapCategoryToType(c?: string): SuggestionCategory {
  if (!c) return 'other';
  const lower = c.toLowerCase();
  if (lower.includes('food') || lower.includes('restaurant') || lower.includes('cafe')) return 'food';
  if (lower.includes('music') || lower.includes('comedy') || lower.includes('theater') || lower.includes('sport')) return 'event';
  if (lower.includes('park') || lower.includes('outdoor')) return 'outdoors';
  if (lower.includes('arcade') || lower.includes('gaming')) return 'gaming';
  return 'experience';
}

function EmptyHint({ hasQuery }: { hasQuery: boolean }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="search" size={36} color={colors.textMuted} />
      <Text style={styles.emptyTitle}>{hasQuery ? 'No results' : "What're you in the mood for?"}</Text>
      <Text style={styles.emptyBody}>
        {hasQuery
          ? 'Try a broader keyword or a different category.'
          : 'Try things like "tacos near me", "live music friday", or "escape rooms".'}
      </Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.lg }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function placePriceLabel(p: PlaceHit): string | null {
  // Only show a badge when Google actually told us the price level. Skip
  // category-based estimates — they're misleading (theme parks aren't $20).
  if (p.priceLevel && p.priceLevel > 0) return '$'.repeat(p.priceLevel);
  return null;
}
function eventPriceLabel(e: EventHit): string | null {
  if (e.priceMin !== undefined && e.priceMax !== undefined && e.priceMax > e.priceMin) {
    return `$${Math.round(e.priceMin)}–${Math.round(e.priceMax)}`;
  }
  if (e.priceMin !== undefined) return e.priceMin === 0 ? 'Free' : `$${Math.round(e.priceMin)}+`;
  return null;
}
function PriceBadge({ label }: { label: string }) {
  return <View style={styles.priceBadge}><Text style={styles.priceBadgeText}>{label}</Text></View>;
}

function PlaceRow({ place, onPress }: { place: PlaceHit; onPress: () => void }) {
  const price = placePriceLabel(place);
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{place.name}</Text>
        <Text style={styles.rowMeta}>
          {place.categoryDisplay ?? place.category}
          {place.rating ? ` · ★${place.rating} (${place.ratingCount ?? '?'})` : ''}
        </Text>
        {place.description && (
          <Text style={styles.rowDescription} numberOfLines={2}>{place.description}</Text>
        )}
      </View>
      {price ? <PriceBadge label={price} /> : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
    </Pressable>
  );
}

function EventRow({ event, onPress }: { event: EventHit; onPress: () => void }) {
  const date = event.startsAt
    ? new Date(event.startsAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    : '';
  const priceLabel = eventPriceLabel(event);
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{event.title}</Text>
        <Text style={styles.rowMeta}>
          {date}
          {event.venueName ? ` · ${event.venueName}` : ''}
          {' · '}
          {event.source}
        </Text>
      </View>
      {priceLabel ? <PriceBadge label={priceLabel} /> : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
    </Pressable>
  );
}

// ─── Date picker modal ─────────────────────────────────────────────────────
// Lightweight month-grid picker — no extra dependency. Lets Hugo navigate up
// to 12 months out and tap any day. Past days are disabled.
function DatePickerModal({
  visible,
  initial,
  onSelect,
  onCancel,
  onClear,
}: {
  visible: boolean;
  initial: Date;
  onSelect: (d: Date) => void;
  onCancel: () => void;
  onClear: () => void;
}) {
  const today = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }, []);
  const maxDate = useMemo(() => {
    const m = new Date(today);
    m.setMonth(m.getMonth() + 12);
    return m;
  }, [today]);

  // Cursor — the month currently being shown. Initialized from the prop, then
  // tracked locally as the user navigates back/forward.
  const [cursor, setCursor] = useState<Date>(() => {
    const c = new Date(initial);
    c.setDate(1);
    c.setHours(0, 0, 0, 0);
    return c;
  });

  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const firstWeekday = cursor.getDay(); // 0=Sun
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();

  // Build a 6×7 grid (42 cells) of Date | null. Leading nulls pad to the first
  // weekday; trailing nulls pad the final week.
  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));
  }
  while (cells.length < 42) cells.push(null);

  const canGoPrev = cursor > new Date(today.getFullYear(), today.getMonth(), 1);
  const canGoNext = cursor < new Date(maxDate.getFullYear(), maxDate.getMonth(), 1);

  const goPrev = () => {
    if (!canGoPrev) return;
    const c = new Date(cursor); c.setMonth(c.getMonth() - 1); setCursor(c);
  };
  const goNext = () => {
    if (!canGoNext) return;
    const c = new Date(cursor); c.setMonth(c.getMonth() + 1); setCursor(c);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={pickerStyles.backdrop} onPress={onCancel}>
        <Pressable style={pickerStyles.card} onPress={() => { /* swallow */ }}>
          <View style={pickerStyles.header}>
            <Pressable onPress={goPrev} hitSlop={12} disabled={!canGoPrev} style={pickerStyles.navBtn}>
              <Ionicons
                name="chevron-back"
                size={20}
                color={canGoPrev ? colors.text : colors.textMuted}
              />
            </Pressable>
            <Text style={pickerStyles.monthLabel}>{monthLabel}</Text>
            <Pressable onPress={goNext} hitSlop={12} disabled={!canGoNext} style={pickerStyles.navBtn}>
              <Ionicons
                name="chevron-forward"
                size={20}
                color={canGoNext ? colors.text : colors.textMuted}
              />
            </Pressable>
          </View>

          <View style={pickerStyles.weekdayRow}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => (
              <Text key={i} style={pickerStyles.weekday}>{w}</Text>
            ))}
          </View>

          <View style={pickerStyles.grid}>
            {cells.map((d, i) => {
              if (!d) return <View key={i} style={pickerStyles.cell} />;
              const isPast = d < today;
              const isToday = d.getTime() === today.getTime();
              return (
                <Pressable
                  key={i}
                  disabled={isPast}
                  onPress={() => onSelect(d)}
                  style={[pickerStyles.cell, isToday && pickerStyles.cellToday]}
                >
                  <Text style={[
                    pickerStyles.cellText,
                    isPast && pickerStyles.cellTextDisabled,
                    isToday && pickerStyles.cellTextToday,
                  ]}>
                    {d.getDate()}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={pickerStyles.footer}>
            <Pressable onPress={onClear} style={pickerStyles.footerBtn}>
              <Text style={pickerStyles.footerBtnText}>Clear</Text>
            </Pressable>
            <Pressable onPress={onCancel} style={pickerStyles.footerBtn}>
              <Text style={pickerStyles.footerBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const pickerStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  navBtn: { padding: 4 },
  monthLabel: { ...typography.body, fontWeight: '700', fontSize: 17 },
  weekdayRow: { flexDirection: 'row', marginBottom: 4 },
  weekday: {
    flex: 1,
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellToday: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 999,
  },
  cellText: { color: colors.text, fontSize: 15, fontWeight: '500' },
  cellTextDisabled: { color: colors.textMuted, opacity: 0.35 },
  cellTextToday: { color: colors.accent, fontWeight: '700' },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  footerBtn: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  footerBtnText: { color: colors.accent, fontWeight: '700' },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  eyebrow: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 1.4 },
  heading: { ...typography.display, fontSize: 28, marginTop: spacing.xs },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  input: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 16,
    color: colors.text,
  },
  banner: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bannerText: { ...typography.caption },
  loading: { padding: spacing.xxl, alignItems: 'center', gap: spacing.md },
  loadingText: { ...typography.caption },
  empty: { padding: spacing.xxl, alignItems: 'center', gap: spacing.sm },
  emptyTitle: { ...typography.title, marginTop: spacing.md },
  emptyBody: { ...typography.caption, textAlign: 'center', paddingHorizontal: spacing.lg },
  sectionTitle: {
    ...typography.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingHorizontal: spacing.lg,
  },
  sectionBody: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowTitle: { ...typography.body, fontWeight: '600' },
  rowMeta: { ...typography.caption, marginTop: 2, textTransform: 'capitalize' },
  rowDescription: { ...typography.caption, fontStyle: 'italic', marginTop: 4, lineHeight: 17 },
  priceBadge: {
    backgroundColor: colors.accentMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    minWidth: 56,
    alignItems: 'center',
  },
  priceBadgeText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  // Fixed-height wrapper for the horizontal date chip scroller — prevents the
  // ScrollView from growing to fill available space and clipping the chips.
  dateChipsBox: {
    height: 50,
    marginTop: spacing.sm,
  },
  dateChipsContent: {
    paddingLeft: spacing.lg,
    paddingRight: spacing.lg,
    alignItems: 'center',
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: spacing.sm,
  },
  dateChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  dateChipText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  dateChipTextActive: { color: colors.bg },
});
