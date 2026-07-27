// ============================================================================
// app/auth/adult.tsx — the 18+ flow: login / signup / forgot password.
// ----------------------------------------------------------------------------
// One screen, three modes. All three wired to lib/auth.ts, which returns clean
// {ok,error} results so we render calm inline messages instead of crashes.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { Logo } from '../../lib/Logo';
import { login, adultSignUp, forgotPassword } from '../../lib/auth';
import { AuthBackdrop } from '../../lib/AuthBackdrop';

type Mode = 'login' | 'signup' | 'forgot';

export default function AdultAuth() {
  const { palette } = useTheme();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // No manual router.replace('/tabs') here — the root Gate (app/_layout.tsx)
  // reactively redirects once its own session state updates via
  // onAuthStateChange. Navigating manually raced that update: if Gate's
  // local session was still null when the forced navigation landed, its own
  // redirect logic bounced straight back to /auth. Leaving `busy` true on
  // success (rather than clearing it in a `finally`) keeps the button
  // showing a spinner right up until the Gate's redirect actually fires,
  // instead of flashing back to interactive for a moment first.
  async function submit() {
    setError(''); setInfo(''); setBusy(true);
    if (mode === 'login') {
      const r = await login(email.trim(), password);
      if (!r.ok) { setBusy(false); setError(r.error); }
    } else if (mode === 'signup') {
      // Minor signup already required a name (app/auth/minor.tsx's
      // validateShared); this screen silently let a blank name fall back to
      // the email's local part with no feedback that what was typed (or
      // left blank) was ignored. Same message as minor's, for consistency.
      if (!name.trim()) { setBusy(false); setError('Please enter a name.'); return; }
      if (!agreed) { setBusy(false); setError('Please agree to the Terms of Service and Privacy Policy to continue.'); return; }
      const r = await adultSignUp(email.trim(), password, name.trim());
      if (!r.ok) { setBusy(false); setError(r.error); }
      // If email confirmation is required, no session exists yet — the Gate
      // will never redirect, so `busy` would otherwise spin forever with no
      // explanation. Drop back to interactive and tell them what's actually
      // happening instead.
      else if (r.needsEmailConfirmation) { setBusy(false); setInfo('Almost there — check your email to confirm your account, then come back and sign in.'); }
    } else {
      const r = await forgotPassword(email.trim());
      setBusy(false);
      if (!r.ok) { setError(r.error); } else { setInfo('Check your email for a reset link.'); }
    }
  }

  const titles: Record<Mode, string> = {
    login: 'Welcome back',
    signup: 'Create your account',
    forgot: 'Reset password',
  };
  const cta: Record<Mode, string> = {
    login: 'Sign in',
    signup: 'Create account',
    forgot: 'Send reset link',
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <AuthBackdrop />
      <ScrollView
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.inner}>
          <Logo size={48} />
          <Text variant="title" style={{ marginTop: 16, marginBottom: 6 }}>{titles[mode]}</Text>
          <Text variant="muted" style={{ textAlign: 'center', marginBottom: 20 }}>
            Private, judgment-free. Your progress stays yours.
          </Text>

          {mode === 'signup' && (
            <Input placeholder="Name" value={name} onChangeText={setName} autoCapitalize="words" />
          )}
          <Input placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          {mode !== 'forgot' && (
            <Input placeholder="Password (6+ chars)" value={password} onChangeText={setPassword} password />
          )}

          {mode === 'signup' && (
            <Pressable
              onPress={() => setAgreed((a) => !a)}
              style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, alignSelf: 'flex-start' }}
            >
              <View style={{
                width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, marginTop: 1,
                borderColor: agreed ? palette.accent : palette.border,
                backgroundColor: agreed ? palette.accent : 'transparent',
                alignItems: 'center', justifyContent: 'center',
              }}>
                {agreed && <Icon name="check-sm" size={12} color={palette.accentInk} strokeWidth={2.4} />}
              </View>
              <Text style={{ flex: 1, fontSize: 12.5, color: palette.textMuted, lineHeight: 18 }}>
                I agree to the{' '}
                <Text style={{ color: palette.accent, textDecorationLine: 'underline' }} onPress={() => router.push('/terms')}>Terms of Service</Text>
                {' '}and{' '}
                <Text style={{ color: palette.accent, textDecorationLine: 'underline' }} onPress={() => router.push('/privacy')}>Privacy Policy</Text>.
              </Text>
            </Pressable>
          )}

          <ErrorText>{error}</ErrorText>
          {info ? <Text style={{ color: palette.good, fontSize: 13, marginTop: 4 }}>{info}</Text> : null}

          <Button
            title={cta[mode]}
            onPress={submit}
            loading={busy}
            disabled={mode === 'signup' && !agreed}
            style={{ marginTop: 8 }}
          />

          {mode === 'login' && (
            <>
              <Button title="Forgot your password?" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('forgot'); }} />
              <Button title="New here? Create an account" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('signup'); }} />
            </>
          )}
          {mode !== 'login' && (
            <Button title="Back to sign in" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('login'); }} />
          )}
          {/* Every other screen in the app uses this same circular icon for
              "go back" -- this form previously used a full-width text
              button instead, a different affordance for the exact same
              action, on the very first screen a new user sees. */}
          <View style={{ marginTop: 12 }}>
            <BackButton onPress={() => router.back()} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', maxWidth: 360, alignItems: 'center' },
});
