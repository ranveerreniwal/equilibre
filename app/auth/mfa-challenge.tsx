// ============================================================================
// app/auth/mfa-challenge.tsx — the one screen a signed-in-but-not-yet-
// verified (aal1, not aal2) session can reach. Gate (app/_layout.tsx)
// redirects here instead of /tabs whenever lib/mfa.ts's needsMfaChallenge()
// is true, and away from here the instant useMarkMfaDone() fires.
// ----------------------------------------------------------------------------
// "Sign out instead" is a real escape hatch, not decoration — without it,
// someone who enrolled 2FA but lost their authenticator device would be
// permanently stuck on this screen with no way back to even try a different
// account.
// ============================================================================

import React, { useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, TextInput } from 'react-native';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { verifyMfaChallenge } from '../../lib/mfa';
import { logout } from '../../lib/auth';
import { useMarkMfaDone } from '../_layout';
import { AuthBackdrop } from '../../lib/AuthBackdrop';
import { ScreenEnter } from '../../lib/ScreenEnter';

export default function MfaChallenge() {
  const { palette } = useTheme();
  const markMfaDone = useMarkMfaDone();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<TextInput>(null);

  async function submit() {
    if (code.trim().length !== 6) return setError('Enter the 6-digit code from your authenticator app.');
    setError('');
    setBusy(true);
    const res = await verifyMfaChallenge(code.trim());
    setBusy(false);
    if (!res.ok) return setError(res.error);
    markMfaDone();
  }

  async function signOutInstead() {
    setBusy(true);
    await logout();
    setBusy(false);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <AuthBackdrop />
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>
          <Logo size={48} />
          <Text variant="title" style={{ marginTop: 16, marginBottom: 6 }}>Two-factor code</Text>
          <Text variant="muted" style={{ textAlign: 'center', marginBottom: 20 }}>
            Enter the 6-digit code from your authenticator app.
          </Text>

          <Input
            ref={inputRef}
            placeholder="123456"
            value={code}
            onChangeText={(t) => { setCode(t.replace(/\D/g, '').slice(0, 6)); setError(''); }}
            keyboardType="number-pad"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={submit}
            style={{ textAlign: 'center', letterSpacing: 6 }}
          />

          <ErrorText>{error}</ErrorText>

          <Button title="Verify" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
          <Button title="Sign out instead" variant="ghost" onPress={signOutInstead} disabled={busy} />
        </View>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', alignItems: 'center' },
});
