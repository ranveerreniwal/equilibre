// ============================================================================
// app/auth/reset-password.tsx — completes the forgot-password flow.
// ----------------------------------------------------------------------------
// Reached only via the real reset link forgotPassword() emails
// (redirectTo: the deployed web app's own /auth/reset-password — see
// lib/auth.ts's WEB_ORIGIN). Establishes a recovery session from
// whatever the link's URL actually contains (see
// lib/auth.ts's establishRecoverySession — handles both PKCE and implicit
// flow shapes), then lets the user set a new password via a real
// supabase.auth.updateUser() call.
//
// Root Gate exception: app/_layout.tsx explicitly does not auto-redirect
// away from this screen even once a session appears — otherwise the
// moment the recovery session is established, the Gate would yank the
// user straight to /tabs before they ever saw the "set new password" form.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { establishRecoverySession, completePasswordReset } from '../../lib/auth';
import { AuthBackdrop } from '../../lib/AuthBackdrop';
import { ScreenEnter } from '../../lib/ScreenEnter';

export default function ResetPasswordScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const url = Linking.useURL();

  const [status, setStatus] = useState<'checking' | 'ready' | 'invalid' | 'done'>('checking');
  const [linkError, setLinkError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    establishRecoverySession(url).then((res) => {
      if (cancelled) return;
      if (res.ok) setStatus('ready');
      else { setLinkError(res.error); setStatus('invalid'); }
    });
    return () => { cancelled = true; };
  }, [url]);

  // Never leave the user stuck on "Confirming…" forever — if the link
  // hasn't resolved to anything within a few seconds (no URL captured, or
  // whatever's wrong isn't one establishRecoverySession recognizes), show
  // a real error with a way back out instead of a dead end.
  useEffect(() => {
    const t = setTimeout(() => {
      setStatus((s) => {
        if (s !== 'checking') return s;
        setLinkError('Could not confirm this reset link. It may be invalid or expired.');
        return 'invalid';
      });
    }, 6000);
    return () => clearTimeout(t);
  }, []);

  async function submit() {
    setError('');
    if (password !== confirm) return setError('Passwords don\'t match.');
    setBusy(true);
    const res = await completePasswordReset(password);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setStatus('done');
  }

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
          <Text variant="title" style={{ marginTop: 16, marginBottom: 6 }}>Reset password</Text>

          {status === 'checking' && (
            <Text variant="muted" style={{ textAlign: 'center', marginTop: 12 }}>
              Confirming your reset link…
            </Text>
          )}

          {status === 'invalid' && (
            <>
              <Text variant="muted" style={{ textAlign: 'center', marginTop: 12, marginBottom: 16 }}>
                {linkError}
              </Text>
              <Button title="Back to sign in" onPress={() => router.replace('/auth/signin')} />
            </>
          )}

          {status === 'ready' && (
            <>
              <Text variant="muted" style={{ textAlign: 'center', marginBottom: 20 }}>
                Choose a new password for your account.
              </Text>
              <Input placeholder="New password (8+ chars, upper, lower & a number)" value={password} onChangeText={setPassword} password />
              <Input placeholder="Confirm new password" value={confirm} onChangeText={setConfirm} password />
              <ErrorText>{error}</ErrorText>
              <Button title="Set new password" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
            </>
          )}

          {status === 'done' && (
            <>
              <Text variant="muted" style={{ textAlign: 'center', marginTop: 12, marginBottom: 16 }}>
                Password updated. Taking you into the app…
              </Text>
              <Button title="Continue" onPress={() => router.replace('/tabs')} />
            </>
          )}
        </View>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', alignItems: 'center' },
});
