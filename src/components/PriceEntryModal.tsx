// PriceEntryModal — pops up when an activity is being completed without a
// confirmed price. User enters what they actually spent (or taps "Free")
// before the activity gets logged + the budget gets deducted.
//
// Also reused for editing an existing activity's cost from History.

import { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '@/theme/colors';

interface Props {
  visible: boolean;
  /** Title of the activity being priced (used for the modal headline). */
  activityTitle?: string;
  /** Existing cost when editing (leave blank when first-logging). */
  initialValue?: number;
  /** "Mark done" vs "Edit cost" — affects the CTA label. */
  mode?: 'log' | 'edit';
  onSubmit: (cost: number) => void;
  onCancel: () => void;
}

const QUICK_PRESETS = [10, 20, 35, 50];

export function PriceEntryModal({
  visible,
  activityTitle,
  initialValue,
  mode = 'log',
  onSubmit,
  onCancel,
}: Props) {
  const [value, setValue] = useState(initialValue !== undefined ? String(initialValue) : '');

  // Reset on every open so old values don't leak between activities.
  useEffect(() => {
    if (visible) setValue(initialValue !== undefined ? String(initialValue) : '');
  }, [visible, initialValue]);

  const handleSubmit = () => {
    const parsed = parseFloat(value.replace(/[^0-9.]/g, ''));
    onSubmit(Number.isFinite(parsed) ? parsed : 0);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={styles.card}
          >
            <View style={styles.header}>
              <View style={styles.iconWrap}>
                <Ionicons name="cash" size={22} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{mode === 'edit' ? 'Update cost' : 'How much did you spend?'}</Text>
                {activityTitle && (
                  <Text style={styles.subtitle} numberOfLines={1}>{activityTitle}</Text>
                )}
              </View>
            </View>

            <View style={styles.amountWrap}>
              <Text style={styles.amountHint}>Type any amount</Text>
              <View style={styles.amountRow}>
                <Text style={styles.dollar}>$</Text>
                <TextInput
                  style={styles.input}
                  value={value}
                  onChangeText={(t) => setValue(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.border}
                  autoFocus
                  selectTextOnFocus
                  maxLength={7}
                />
              </View>
              <View style={styles.amountUnderline} />
            </View>

            <Text style={styles.presetsLabel}>Or pick a quick amount</Text>
            <View style={styles.presets}>
              {QUICK_PRESETS.map((p) => (
                <Pressable key={p} style={styles.preset} onPress={() => setValue(String(p))}>
                  <Text style={styles.presetText}>${p}</Text>
                </Pressable>
              ))}
              <Pressable style={[styles.preset, styles.freePreset]} onPress={() => setValue('0')}>
                <Text style={[styles.presetText, { color: colors.bg }]}>Free</Text>
              </Pressable>
            </View>

            <View style={styles.actions}>
              <Pressable style={styles.cancelBtn} onPress={onCancel}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.submitBtn} onPress={handleSubmit}>
                <Text style={styles.submitText}>{mode === 'edit' ? 'Save' : 'Log it'}</Text>
              </Pressable>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...typography.title, fontSize: 18 },
  subtitle: { ...typography.caption, marginTop: 2 },
  amountWrap: { marginTop: spacing.lg, marginBottom: spacing.md, alignItems: 'center' },
  amountHint: { ...typography.caption, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1.4, color: colors.accent },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  amountUnderline: {
    height: 2,
    width: 140,
    backgroundColor: colors.accent,
    marginTop: 4,
    borderRadius: 1,
  },
  dollar: { fontSize: 28, color: colors.textMuted, fontWeight: '700' },
  input: {
    fontSize: 56,
    fontWeight: '800',
    color: colors.text,
    minWidth: 110,
    textAlign: 'center',
  },
  presetsLabel: {
    ...typography.caption,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center' },
  preset: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
  },
  freePreset: { backgroundColor: colors.accent, borderColor: colors.accent },
  presetText: { color: colors.text, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  cancelBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelText: { color: colors.textMuted, fontWeight: '600' },
  submitBtn: {
    flex: 2,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  submitText: { color: colors.bg, fontWeight: '700', fontSize: 15 },
});
