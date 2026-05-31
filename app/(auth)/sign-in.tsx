import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Keyboard, TouchableWithoutFeedback } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, Link } from 'expo-router';
import { useSignIn } from '@clerk/clerk-expo';
import { colors, radius, spacing, typography } from '@/theme/colors';

export default function SignIn() {
  const router = useRouter();
  const { signIn, setActive, isLoaded } = useSignIn();

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);

  const startEmailFlow = async () => {
    if (!isLoaded || !signIn) return;
    if (!email.trim()) {
      Alert.alert('Email required');
      return;
    }
    setBusy(true);
    try {
      const attempt = await signIn.create({ identifier: email.trim() });
      const emailFactor = attempt.supportedFirstFactors?.find(
        (f) => f.strategy === 'email_code'
      );
      if (!emailFactor || emailFactor.strategy !== 'email_code') {
        Alert.alert('Email sign-in not configured', 'Enable Email Code in your Clerk dashboard.');
        return;
      }
      await signIn.prepareFirstFactor({
        strategy: 'email_code',
        emailAddressId: emailFactor.emailAddressId,
      });
      setStage('code');
    } catch (e: unknown) {
      Alert.alert('Sign in failed', e instanceof Error ? e.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    if (!isLoaded || !signIn) return;
    setBusy(true);
    try {
      const attempt = await signIn.attemptFirstFactor({
        strategy: 'email_code',
        code: code.trim(),
      });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        router.replace('/');
      } else {
        Alert.alert('Couldn’t verify', 'Please try again.');
      }
    } catch (e: unknown) {
      Alert.alert('Verification failed', e instanceof Error ? e.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between' }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
      <View>
        <Text style={styles.eyebrow}>FunFund</Text>
        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>
          {stage === 'email' ? "We'll email you a 6-digit code." : `Code sent to ${email}`}
        </Text>

        {stage === 'email' ? (
          <TextInput
            style={styles.input}
            placeholder="you@example.com"
            placeholderTextColor={colors.textMuted}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            editable={!busy}
          />
        ) : (
          <TextInput
            style={[styles.input, styles.code]}
            placeholder="123456"
            placeholderTextColor={colors.textMuted}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            editable={!busy}
          />
        )}

        <Pressable
          style={[styles.cta, busy && { opacity: 0.6 }]}
          onPress={stage === 'email' ? startEmailFlow : verifyCode}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color={colors.bg} />
          ) : (
            <Text style={styles.ctaText}>{stage === 'email' ? 'Send code' : 'Verify'}</Text>
          )}
        </Pressable>

        {stage === 'code' && (
          <Pressable onPress={() => setStage('email')}>
            <Text style={styles.secondary}>Use a different email</Text>
          </Pressable>
        )}
      </View>

      <View style={{ alignItems: 'center', paddingTop: spacing.xl }}>
        <Text style={styles.footer}>Don't have an account?</Text>
        <Link href="/(auth)/sign-up" replace>
          <Text style={styles.footerLink}>Sign up</Text>
        </Link>
      </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: spacing.xl, justifyContent: 'space-between', paddingVertical: spacing.xxl, backgroundColor: colors.bg },
  eyebrow: { ...typography.caption, color: colors.accent, textTransform: 'uppercase', letterSpacing: 2 },
  title: { ...typography.display, fontSize: 32, marginTop: spacing.sm },
  subtitle: { ...typography.caption, marginTop: spacing.xs, marginBottom: spacing.xl },
  input: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 16,
  },
  code: {
    fontSize: 28,
    textAlign: 'center',
    letterSpacing: 6,
    fontWeight: '700',
  },
  cta: {
    backgroundColor: colors.accent,
    paddingVertical: spacing.lg,
    borderRadius: radius.pill,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  ctaText: { color: colors.bg, fontWeight: '700', fontSize: 16 },
  secondary: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg },
  footer: { ...typography.caption },
  footerLink: { ...typography.body, color: colors.accent, fontWeight: '700', marginTop: spacing.xs },
});
