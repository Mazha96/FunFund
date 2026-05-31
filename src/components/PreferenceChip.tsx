import { Pressable, Text, StyleSheet } from 'react-native';
import { colors, radius, spacing } from '@/theme/colors';

interface Props {
  label: string;
  selected: boolean;
  onPress: () => void;
  variant?: 'positive' | 'negative';
}

export function PreferenceChip({ label, selected, onPress, variant = 'positive' }: Props) {
  const activeBg = variant === 'positive' ? colors.accent : colors.danger;
  const activeText = variant === 'positive' ? colors.bg : colors.text;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        selected && { backgroundColor: activeBg, borderColor: activeBg },
      ]}
    >
      <Text style={[styles.label, selected && { color: activeText }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: {
    color: colors.text,
    fontWeight: '600',
  },
});
