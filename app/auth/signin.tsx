// ============================================================================
// app/auth/signin.tsx — sign in (existing accounts only), any age.
// ----------------------------------------------------------------------------
// A single email + password form — account_type/age was already decided at
// signup and lives on the profile row; signing in never needs to ask again.
// Two modes: 'signin' and 'forgot' (password reset request).
// ============================================================================

import React, { useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText, BackButton } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { login, forgotPassword } from '../../lib/auth';
import { AuthBackdrop } from '../../lib/AuthBackdrop';
import { ScreenEnter } from '../../lib/ScreenEnter';

type Mode = 'signin' | 'forgot';

export default function SignIn() {
  const { palette } = useTheme();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signin');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  // No manual router.replace('/tabs') on success — the root Gate
  // (app/_layout.tsx) reactively redirects once its own session state
  // updates via onAuthStateChange (see lib/auth.ts's header comment for why
  // navigating manually here races that update). `busy` stays true on
  // success so the button keeps spinning until the Gate's redirect fires.
  async function submit() {
    setError(''); setInfo(''); setBusy(true);
    if (mode === 'signin') {
      const r = await login(email.trim(), password);
      if (!r.ok) { setBusy(false); setError(r.error); }
    } else {
      const r = await forgotPassword(email.trim());
      setBusy(false);
      if (!r.ok) { setError(r.error); } else { setInfo('Check your email for a reset link.'); }
    }
  }

  const titles: Record<Mode, string> = {
    signin: 'Welcome back',
    forgot: 'Reset password',
  };
  const cta: Record<Mode, string> = {
    signin: 'Sign in',
    forgot: 'Send reset link',
  };

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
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

          <Input
            placeholder="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="username"
            returnKeyType={mode === 'signin' ? 'next' : 'done'}
            onSubmitEditing={() => (mode === 'signin' ? passwordRef.current?.focus() : submit())}
            blurOnSubmit={mode !== 'signin'}
          />
          {mode === 'signin' && (
            <Input
              ref={passwordRef}
              placeholder="Password"
              value={password}
              onChangeText={setPassword}
              password
              autoComplete="password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={submit}
            />
          )}

          <ErrorText>{error}</ErrorText>
          {info ? <Text style={{ color: palette.good, fontSize: 13, marginTop: 4 }}>{info}</Text> : null}

          <Button title={cta[mode]} onPress={submit} loading={busy} style={{ marginTop: 8 }} />

          {mode === 'signin' ? (
            <>
              <Button title="Forgot your password?" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('forgot'); }} />
              <Button title="New here? Create an account" variant="ghost" onPress={() => router.replace('/auth/signup')} />
            </>
          ) : (
            <Button title="Back to sign in" variant="ghost" onPress={() => { setError(''); setInfo(''); setMode('signin'); }} />
          )}

          <View style={{ marginTop: 12 }}>
            <BackButton onPress={() => router.back()} />
          </View>
        </View>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', alignItems: 'center' },
});
