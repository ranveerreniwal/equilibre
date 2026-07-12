// ============================================================================
// app/auth/adult.tsx — the 18+ flow: login / signup / forgot password.
// ----------------------------------------------------------------------------
// One screen, three modes. All three wired to lib/auth.ts, which returns clean
// {ok,error} results so we render calm inline messages instead of crashes.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { login, adultSignUp, forgotPassword } from '../../lib/auth';

type Mode = 'login' | 'signup' | 'forgot';

export default function AdultAuth() {
  const { palette } = useTheme();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      const r = await adultSignUp(email.trim(), password, name.trim());
      if (!r.ok) { setBusy(false); setError(r.error); }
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
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.wrap}
      keyboardShouldPersistTaps="handled"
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
          <Input placeholder="Password (min 6 characters)" value={password} onChangeText={setPassword} password />
        )}

        <ErrorText>{error}</ErrorText>
        {info ? <Text style={{ color: palette.good, fontSize: 13, marginTop: 4 }}>{info}</Text> : null}

        <Button title={cta[mode]} onPress={submit} loading={busy} style={{ marginTop: 8 }} />

        {mode === 'login' && (
          <>
            <Button title="Forgot your password?" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('forgot'); }} />
            <Button title="New here? Create an account" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('signup'); }} />
          </>
        )}
        {mode !== 'login' && (
          <Button title="Back to sign in" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('login'); }} />
        )}
        <Button title="Back" variant="ghost" onPress={() => router.back()} style={{ opacity: 0.7 }} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', maxWidth: 360, alignItems: 'center' },
});
