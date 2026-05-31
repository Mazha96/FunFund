import { View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, radius, spacing, typography } from '@/theme/colors';

export default function Welcome() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>FunFund</Text>
        <Text style={styles.title}>Give yourself an allowance{'\n'}for fun.</Text>
        <Text style={styles.subtitle}>
          Set a weekly budget. Tell us what you like. We'll find things to do
          that fit — and keep you on budget.
        </Text>
      </View>

      <View style={styles.bullets}>
        <Bullet text="Set a weekly cap so 'fun money' is a real thing" />
        <Bullet text="Get a few curated picks each week" />
        <Bullet text="Log what you did and watch your taste sharpen" />
      </View>

      <Pressable style={styles.cta} onPress={() => router.push('/(onboarding)/budget')}>
        <Text style={styles.ctaText}>Get started</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={styles.bullet}>
      <View style={styles.dot} />
      <Text style={styles.bulletText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: spacing.xl, justifyContent: 'space-between', paddingVertical: spacing.xl },
  hero: { marginTop: spacing.xxl },
  eyebrow: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 2 },
  title: { ...typography.display, fontSize: 38, marginTop: spacing.md, lineHeight: 46 },
  subtitle: { ...typography.body, color: colors.textMuted, marginTop: spacing.md },
  bullets: { gap: spacing.md },
  bullet: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  bulletText: { ...typography.body, flex: 1 },
  cta: { backgroundColor: colors.accent, paddingVertical: spacing.lg, borderRadius: radius.pill, alignItems: 'center' },
  ctaText: { color: colors.bg, fontWeight: '700', fontSize: 16 },
});
