import { View, Text, StyleSheet, Pressable } from 'react-native';
import { colors, radius, spacing, typography } from '@/theme/colors';
import { formatMoney } from '@/lib/budget';
import type { Suggestion } from '@/types';

interface Props {
  suggestion: Suggestion;
  onBook: () => void;
  onSkip: () => void;
  affordable: boolean;
}

const CATEGORY_EMOJI: Record<Suggestion['category'], string> = {
  food: 'food',
  experience: 'play',
  event: 'event',
  gaming: 'game',
  outdoors: 'park',
  other: 'thing',
};

function priceLabel(s: Suggestion): string {
  // Real numeric price + range (event with priceMin/priceMax)
  if (s.estimatedCost > 0 && s.priceMax && s.priceMax > s.estimatedCost) {
    return `${formatMoney(s.estimatedCost)} – ${formatMoney(s.priceMax)}`;
  }
  // Real numeric price (event with priceMin only)
  if (s.estimatedCost > 0) return `from ${formatMoney(s.estimatedCost)}`;
  // Free
  if (s.estimatedCost === 0 && s.priceMax === 0) return 'Free';
  // Place — use Google's $-tier
  if (s.priceLevel && s.priceLevel > 0) return '$'.repeat(s.priceLevel);
  // Truly unknown
  return 'Price varies';
}

export function SuggestionCard({ suggestion, onBook, onSkip, affordable }: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.tagRow}>
        <Text style={styles.tag}>{CATEGORY_EMOJI[suggestion.category]}</Text>
        {suggestion.travelMinutes !== undefined && (
          <Text style={styles.tagMuted}>{suggestion.travelMinutes} min away</Text>
        )}
        <Text style={styles.tagMuted}>{suggestion.durationMinutes} min</Text>
      </View>

      <Text style={styles.title}>{suggestion.title}</Text>
      <Text style={styles.vibe}>{suggestion.vibe}</Text>

      <View style={styles.divider} />

      <Text style={styles.why}>{suggestion.why}</Text>

      <View style={styles.footer}>
        <Text style={[styles.price, !affordable && { color: colors.danger }]}>
          {priceLabel(suggestion)}
        </Text>
        <View style={styles.buttons}>
          <Pressable style={styles.skip} onPress={onSkip}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
          <Pressable
            style={[styles.book, !affordable && styles.bookDisabled]}
            onPress={onBook}
            disabled={!affordable}
          >
            <Text style={styles.bookText}>{affordable ? 'I did this' : 'Over budget'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tagRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  tag: {
    backgroundColor: colors.accentMuted,
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  tagMuted: {
    color: colors.textMuted,
    fontSize: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  title: {
    ...typography.title,
    marginTop: spacing.md,
  },
  vibe: {
    ...typography.caption,
    marginTop: spacing.xs,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  why: {
    ...typography.body,
    fontStyle: 'italic',
    color: colors.textMuted,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
  },
  price: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  skip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  skipText: {
    color: colors.textMuted,
    fontWeight: '600',
  },
  book: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  bookDisabled: {
    backgroundColor: colors.surfaceElevated,
  },
  bookText: {
    color: colors.bg,
    fontWeight: '700',
  },
});
