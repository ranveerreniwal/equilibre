// ============================================================================
// app/auth/confirmed.tsx — landing screen for the signup confirmation link
// (emailRedirectTo, set in lib/auth.ts's confirmationRedirectTo()).
// ----------------------------------------------------------------------------
// Tapping "Confirm email address" in the email hits Supabase's /verify
// endpoint, which marks the account confirmed AND redirects back here with
// either a PKCE `?code=` or an implicit `#access_token=...&refresh_token=...`
// — establishRecoverySession() already parses both shapes generically (it
// was written for the password-reset link, but nothing about it is
// recovery-specific). Once that succeeds, `session` becomes real and the
// root Gate (app/_layout.tsx) takes over: no exception needed here like
// reset-password.tsx's `inPasswordReset`, since going straight into
// onboarding/tabs is exactly the right outcome for a freshly-confirmed
// signup — unlike a password reset, there's no extra step the user still
// needs to complete on this screen.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { View, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { establishRecoverySession } from '../../lib/auth';
import { AuthBackdrop } from '../../lib/AuthBackdrop';
import { ScreenEnter } from '../../lib/ScreenEnter';

export default function ConfirmedScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const url = Linking.useURL();

  const [status, setStatus] = useState<'checking' | 'invalid'>('checking');
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    establishRecoverySession(url).then((res) => {
      if (cancelled) return;
      if (!res.ok) { setLinkError(res.error); setStatus('invalid'); }
      // On success, leave status as 'checking' — the Gate redirects itself
      // the moment `session` updates, so there's nothing further to render.
    });
    return () => { cancelled = true; };
  }, [url]);

  useEffect(() => {
    const t = setTimeout(() => {
      setStatus((s) => {
        if (s !== 'checking') return s;
        setLinkError('Could not confirm this link. It may be invalid or expired.');
        return 'invalid';
      });
    }, 6000);
    return () => clearTimeout(t);
  }, []);

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <AuthBackdrop />
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.inner}>
          <Logo size={48} />
          <Text variant="title" style={{ marginTop: 16, marginBottom: 6 }}>
            {status === 'checking' ? 'Confirming your email…' : 'Confirmation link'}
          </Text>

          {status === 'checking' && (
            <ActivityIndicator color={palette.accent} style={{ marginTop: 12 }} />
          )}

          {status === 'invalid' && (
            <>
              <Text variant="muted" style={{ textAlign: 'center', marginTop: 12, marginBottom: 16 }}>
                {linkError}
              </Text>
              <Button title="Back to sign in" onPress={() => router.replace('/auth/signin')} />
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
