// DetailSheet — bottom sheet showing a unified detail view for any item the
// user can act on: a Place (Google), an Event (TM/EB/SG), or an AI-generated
// Suggestion (from suggest-activities).
//
// Three buttons: Add to plans · Open in Maps · Book (greyed, "Coming soon").
// Tap outside to dismiss. iOS swipe-to-dismiss handled by Modal's transparent.

import { useEffect, useRef } from 'react';
import {
  Animated,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { formatMoney } from '@/lib/budget';

export type DetailKind = 'place' | 'event' | 'suggestion';

export interface DetailItem {
  kind: DetailKind;
  title: string;
  category?: string;
  categoryDisplay?: string;   // e.g. "Italian Restaurant" vs raw "italian_restaurant"
  rating?: number;            // for places
  ratingCount?: number;       // for places
  priceLevel?: number;        // 0–4, for places
  estimatedCost?: number;     // for events / suggestions (min if range)
  priceMax?: number;          // for events with a price range
  startsAt?: string;          // for events
  durationMinutes?: number;   // for suggestions
  venueName?: string;         // for events
  address?: string;
  city?: string;
  vibe?: string;
  why?: string;
  description?: string;       // editorial summary from Google Places
  hoursToday?: string;        // e.g. "11:00 AM – 10:00 PM"
  phoneNumber?: string;
  externalUrl?: string;       // booking URL or maps URL
  source?: string;
}

interface Props {
  item: DetailItem | null;
  onClose: () => void;
  onAddToPlans?: (item: DetailItem) => void;
}

export function DetailSheet({ item, onClose, onAddToPlans }: Props) {
  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (item) {
      Animated.timing(slideAnim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    } else {
      slideAnim.setValue(0);
    }
  }, [item, slideAnim]);

  if (!item) return null;

  const translateY = slideAnim.interpolate({ inputRange: [0, 1], outputRange: [600, 0] });

  const priceText = formatPrice(item);
  const dateText = item.startsAt ? formatEventDate(item.startsAt) : null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Animated.View
          style={[styles.sheet, { transform: [{ translateY }] }]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <View style={styles.iconWrap}>
              <Ionicons
                name={iconFor(item.kind, item.category)}
                size={22}
                color={colors.accent}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
              {(item.categoryDisplay || item.category) && (
                <Text style={styles.subtitle}>
                  {item.categoryDisplay || item.category}
                  {item.source ? ` · ${item.source}` : ''}
                </Text>
              )}
            </View>
          </View>

          {item.description && (
            <Text style={styles.description}>{item.description}</Text>
          )}

          <View style={styles.metaRow}>
            {priceText && <Chip label={priceText} icon="pricetag" />}
            {item.rating !== undefined && (
              <Chip
                label={`${item.rating}${item.ratingCount ? ` (${formatCount(item.ratingCount)})` : ''}`}
                icon="star"
              />
            )}
            {dateText && <Chip label={dateText} icon="calendar" />}
            {item.durationMinutes !== undefined && (
              <Chip label={`${item.durationMinutes} min`} icon="time" />
            )}
            {item.hoursToday && <Chip label={item.hoursToday} icon="time" />}
          </View>

          {(item.address || item.city || item.venueName) && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Where</Text>
              <Text style={styles.sectionBody}>
                {[item.venueName, item.address, item.city].filter(Boolean).join(' · ')}
              </Text>
            </View>
          )}

          {item.vibe && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Vibe</Text>
              <Text style={styles.sectionBody}>{item.vibe}</Text>
            </View>
          )}

          {item.why && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Why this</Text>
              <Text style={styles.sectionBody}>{item.why}</Text>
            </View>
          )}

          <View style={styles.actions}>
            <ActionButton
              label="Add to plans"
              icon="bookmark"
              variant="primary"
              onPress={() => {
                onAddToPlans?.(item);
                onClose();
              }}
            />
            <ActionButton
              label={item.kind === 'event' ? 'Open event page' : 'Open in Maps'}
              icon={item.kind === 'event' ? 'open' : 'map'}
              variant="secondary"
              disabled={!item.externalUrl}
              onPress={() => item.externalUrl && Linking.openURL(item.externalUrl)}
            />
            <ActionButton
              label="Book — coming soon"
              icon="card"
              variant="secondary"
              disabled
              onPress={() => {}}
            />
          </View>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function iconFor(kind: DetailKind, category?: string): React.ComponentProps<typeof Ionicons>['name'] {
  if (kind === 'event') return 'musical-notes';
  if (kind === 'suggestion') return 'sparkles';
  // place: lean on category
  if (!category) return 'location';
  const c = category.toLowerCase();
  if (c.includes('restaurant') || c.includes('food') || c.includes('cafe') || c.includes('coffee')) return 'restaurant';
  if (c.includes('bar') || c.includes('night')) return 'wine';
  if (c.includes('park') || c.includes('outdoor')) return 'leaf';
  if (c.includes('gym') || c.includes('sport')) return 'barbell';
  return 'location';
}

function formatPrice(item: DetailItem): string | null {
  // Event with a real price range: e.g. "$25 – $80"
  if (item.estimatedCost !== undefined && item.priceMax !== undefined && item.priceMax > item.estimatedCost) {
    return `${formatMoney(item.estimatedCost)} – ${formatMoney(item.priceMax)}`;
  }
  // Single number (suggestion's estimate, or event with one price tier).
  if (item.estimatedCost !== undefined) {
    return item.estimatedCost === 0 ? 'Free' : `from ${formatMoney(item.estimatedCost)}`;
  }
  // Place — fall back to Google's $$ price level.
  if (item.priceLevel !== undefined && item.priceLevel > 0) return '$'.repeat(item.priceLevel);
  return null;
}

function formatEventDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return iso.slice(0, 16);
  }
}

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

// ─── Sub-components ─────────────────────────────────────────────────────────

function Chip({ label, icon }: { label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <View style={styles.chip}>
      <Ionicons name={icon} size={14} color={colors.textMuted} />
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

function ActionButton({
  label,
  icon,
  variant,
  disabled,
  onPress,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  variant: 'primary' | 'secondary';
  disabled?: boolean;
  onPress: () => void;
}) {
  const isPrimary = variant === 'primary';
  return (
    <Pressable
      style={[
        styles.action,
        isPrimary ? styles.actionPrimary : styles.actionSecondary,
        disabled && { opacity: 0.4 },
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <Ionicons name={icon} size={18} color={isPrimary ? colors.bg : colors.text} />
      <Text style={[styles.actionLabel, isPrimary && { color: colors.bg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  headerRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...typography.title, fontSize: 20 },
  subtitle: { ...typography.caption, marginTop: 2, textTransform: 'capitalize' },
  description: {
    ...typography.body,
    fontSize: 14,
    color: colors.textMuted,
    fontStyle: 'italic',
    marginTop: spacing.md,
    lineHeight: 20,
  },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceElevated,
  },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '500' },
  section: { marginTop: spacing.lg },
  sectionLabel: { ...typography.caption, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  sectionBody: { ...typography.body, marginTop: spacing.xs, lineHeight: 22 },
  actions: { marginTop: spacing.xl, gap: spacing.sm },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
  },
  actionPrimary: { backgroundColor: colors.accent },
  actionSecondary: { backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
  actionLabel: { color: colors.text, fontWeight: '600', fontSize: 15 },
});
