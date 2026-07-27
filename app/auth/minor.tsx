// ============================================================================
// app/auth/minor.tsx — the under-18 flow.
// ----------------------------------------------------------------------------
// Two sub-modes (spec Branch 1 & 2):
//   'choose' -> pick how to sign up
//   'code'   -> link to a guardian via their code (minorCodeSignUp)
//   'email'  -> private, unlinked account (minorEmailSignUp)
// A birth-year field verifies the account really is under 18 before creating it.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { Logo } from '../../lib/Logo';
import { minorCodeSignUp, minorEmailSignUp, isUnder18, meetsMinimumAge, MIN_SIGNUP_AGE } from '../../lib/auth';
import { AuthBackdrop } from '../../lib/AuthBackdrop';

type Mode = 'choose' | 'code' | 'email';

export default function MinorAuth() {
  const { palette } = useTheme();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('choose');

  // shared form state
  const [name, setName] = useState('');
  const [year, setYear] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const thisYear = new Date().getFullYear();

  function validateShared(): string | null {
    if (!name.trim()) return 'Please enter a name.';
    const y = parseInt(year, 10);
    if (!y || y < thisYear - 100 || y > thisYear) return 'Enter a valid birth year.';
    if (!isUnder18(y)) return 'This path is for under-18 accounts. Use the 18+ option.';
    if (!meetsMinimumAge(y)) return `Équilibre isn't available for anyone under ${MIN_SIGNUP_AGE} yet.`;
    if (!agreed) return 'Please agree to the Terms of Service and Privacy Policy to continue.';
    return null;
  }

  // No manual router.replace('/tabs') on success — the root Gate
  // (app/_layout.tsx) reactively redirects once its own session state
  // updates via onAuthStateChange. Navigating manually here raced that
  // update and could bounce straight back to /auth (see lib/auth.ts's
  // header comment). `busy` stays true on success so the button keeps
  // spinning until the Gate's own redirect actually fires.
  async function submitEmail() {
    setError(''); setInfo('');
    const v = validateShared();
    if (v) return setError(v);
    setBusy(true);
    const res = await minorEmailSignUp(email.trim(), password, name.trim(), parseInt(year, 10));
    if (!res.ok) { setBusy(false); setError(res.error); }
    // If email confirmation is required, no session exists yet — the Gate
    // will never redirect, so `busy` would otherwise spin forever with no
    // explanation. Drop back to interactive and tell them what's happening.
    else if (res.needsEmailConfirmation) { setBusy(false); setInfo('Almost there — check your email to confirm your account, then come back and sign in.'); }
  }

  async function submitCode() {
    setError(''); setInfo('');
    const v = validateShared();
    if (v) return setError(v);
    setBusy(true);
    const res = await minorCodeSignUp(
      email.trim(), password, name.trim(), parseInt(year, 10), code.trim(),
    );
    if (!res.ok) { setBusy(false); setError(res.error); }
    // Same email-confirmation gap as submitEmail — the guardian link couldn't
    // be redeemed yet either, so point them at Family's own retry-code flow.
    else if (res.needsEmailConfirmation) { setBusy(false); setInfo('Almost there — check your email to confirm your account, then sign in and add your guardian code from the Family screen.'); }
  }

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

          {mode === 'choose' && (
            <>
              <Text variant="title" style={{ marginTop: 16, marginBottom: 6 }}>Your account</Text>
              <Text variant="muted" style={{ textAlign: 'center', marginBottom: 24 }}>
                Choose how you'd like to get started.
              </Text>
              <Button title="Create a private account (email)" onPress={() => { setError(''); setMode('email'); }} />
              <Button title="Use a guardian's code" variant="ghost" onPress={() => { setError(''); setMode('code'); }} />
              {/* Every other screen in the app uses this same circular icon
                  for "go back" -- this form previously used a full-width
                  text button instead, a different affordance for the exact
                  same action, on one of the very first screens a new user
                  sees. */}
              <View style={{ marginTop: 12 }}>
                <BackButton onPress={() => router.back()} />
              </View>
              <Text variant="muted" style={{ fontSize: 12, textAlign: 'center', marginTop: 16 }}>
                A private account is completely isolated — no one is linked to it.
              </Text>
            </>
          )}

          {(mode === 'email' || mode === 'code') && (
            <>
              <Text variant="title" style={{ marginTop: 16, marginBottom: 6 }}>
                {mode === 'code' ? 'Link with a guardian' : 'Private account'}
              </Text>
              <Text variant="muted" style={{ textAlign: 'center', marginBottom: 16 }}>
                {mode === 'code'
                  ? 'Enter the code your guardian generated for you.'
                  : 'This account stays private to you.'}
              </Text>

              <Input placeholder="Name" value={name} onChangeText={setName} autoCapitalize="words" />
              <Input placeholder="Birth year (e.g. 2010)" value={year} onChangeText={setYear} keyboardType="number-pad" maxLength={4} />
              <Input placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
              <Input placeholder="Password (6+ chars)" value={password} onChangeText={setPassword} password />
              {mode === 'code' && (
                <Input placeholder="Guardian code (e.g. EQ7X2A)" value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={10} />
              )}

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

              <ErrorText>{error}</ErrorText>
              {info ? <Text style={{ color: palette.good, fontSize: 13, marginTop: 4 }}>{info}</Text> : null}

              <Button
                title={mode === 'code' ? 'Link & create account' : 'Create account'}
                onPress={mode === 'code' ? submitCode : submitEmail}
                loading={busy}
                disabled={!agreed}
                style={{ marginTop: 8 }}
              />
              <View style={{ marginTop: 12 }}>
                <BackButton onPress={() => { setError(''); setMode('choose'); }} />
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', maxWidth: 360, alignItems: 'center' },
});
