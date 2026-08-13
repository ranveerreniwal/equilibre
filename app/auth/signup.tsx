// ============================================================================
// app/auth/signup.tsx — create an account. Above 18 / Below 18 toggle
// instead of a separate age-gate screen up front — age only matters here,
// for account creation (minor protections, optional guardian linking), so
// it's asked as part of the form instead of before the user even knows
// whether they're signing in or up.
// ----------------------------------------------------------------------------
// Defaults to Below 18 deliberately, not Above 18 — the safer failure mode
// if someone doesn't notice the toggle is under-collecting (an extra birth-
// year field, still requires the trailing age check to pass) rather than a
// minor silently landing on the adult path with none of the minor
// protections. isUnder18()/meetsMinimumAge() below still validate for real
// either way, exactly as the old two-screen flow did.
//
// Guardian code is now an OPTIONAL field on the Below-18 path rather than
// its own "sign in" method — a code is a single-use, 7-day-expiring link
// token (redeem_guardian_code, migration 0032+), not a durable credential,
// so it only ever makes sense at the moment an account is created.
// ============================================================================

import React, { useRef, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet, TextInput, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button, Input, ErrorText, BackButton, usePressScale } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { Logo } from '../../lib/Logo';
import { adultSignUp, minorEmailSignUp, minorCodeSignUp, isUnder18, meetsMinimumAge, MIN_SIGNUP_AGE } from '../../lib/auth';
import { AuthBackdrop } from '../../lib/AuthBackdrop';
import { track } from '../../lib/analytics';
import { ScreenEnter } from '../../lib/ScreenEnter';

type AgeGroup = 'below18' | 'above18';

export default function SignUp() {
  const { palette } = useTheme();
  const router = useRouter();
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('below18');

  const [name, setName] = useState('');
  const [year, setYear] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [dataConsent, setDataConsent] = useState(false);
  const agreeScale = usePressScale();
  const dataConsentScale = usePressScale();
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<TextInput>(null);
  const yearRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const codeRef = useRef<TextInput>(null);

  const thisYear = new Date().getFullYear();

  function switchAgeGroup(next: AgeGroup) {
    setAgeGroup(next);
    setError(''); setInfo('');
  }

  // No manual router.replace('/tabs') on success — the root Gate
  // (app/_layout.tsx) reactively redirects once its own session state
  // updates via onAuthStateChange (see lib/auth.ts's header comment).
  // `busy` stays true on success so the button keeps spinning until the
  // Gate's redirect actually fires.
  async function submit() {
    setError(''); setInfo('');
    if (!name.trim()) return setError('Please enter a name.');
    if (!agreed) return setError('Please agree to the Terms of Service and Privacy Policy to continue.');
    if (!dataConsent) return setError('Please consent to data collection to continue.');

    setBusy(true);

    if (ageGroup === 'above18') {
      const r = await adultSignUp(email.trim(), password, name.trim(), dataConsent);
      if (!r.ok) { setBusy(false); setError(r.error); }
      else {
        track('signup_completed');
        if (r.needsEmailConfirmation) { setBusy(false); setInfo('Almost there — check your email to confirm your account, then come back and sign in.'); }
      }
      return;
    }

    // Below 18
    const y = parseInt(year, 10);
    if (!y || y < thisYear - 100 || y > thisYear) { setBusy(false); return setError('Enter a valid birth year.'); }
    if (!isUnder18(y)) { setBusy(false); return setError('That birth year is 18 or older — use the Above 18 option instead.'); }
    if (!meetsMinimumAge(y)) { setBusy(false); return setError(`Équilibre isn't available for anyone under ${MIN_SIGNUP_AGE} yet.`); }

    const trimmedCode = code.trim();
    if (trimmedCode && !/^EQ[A-Z0-9]{4}$/.test(trimmedCode.toUpperCase())) {
      setBusy(false); return setError('That guardian code doesn’t look right.');
    }

    if (trimmedCode) {
      const r = await minorCodeSignUp(email.trim(), password, name.trim(), y, trimmedCode, dataConsent);
      if (!r.ok) { setBusy(false); setError(r.error); }
      else {
        track('signup_completed');
        if (r.needsEmailConfirmation) { setBusy(false); setInfo('Almost there — check your email to confirm your account, then sign in and add your guardian code from the Family screen.'); }
      }
    } else {
      const r = await minorEmailSignUp(email.trim(), password, name.trim(), y, dataConsent);
      if (!r.ok) { setBusy(false); setError(r.error); }
      else {
        track('signup_completed');
        if (r.needsEmailConfirmation) { setBusy(false); setInfo('Almost there — check your email to confirm your account, then come back and sign in.'); }
      }
    }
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
          <Text variant="title" style={{ marginTop: 16, marginBottom: 6 }}>Create your account</Text>
          <Text variant="muted" style={{ textAlign: 'center', marginBottom: 20 }}>
            Private, judgment-free. Your progress stays yours.
          </Text>

          <View style={styles.toggleRow}>
            {(['below18', 'above18'] as const).map((g) => (
              <AgeGroupToggleButton key={g} group={g} active={ageGroup === g} onPress={() => switchAgeGroup(g)} />
            ))}
          </View>

          <Input
            ref={nameRef}
            placeholder="Name"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            onSubmitEditing={() => (ageGroup === 'below18' ? yearRef.current?.focus() : emailRef.current?.focus())}
            blurOnSubmit={false}
          />
          {ageGroup === 'below18' && (
            <Input
              ref={yearRef}
              placeholder="Birth year (e.g. 2010)"
              value={year}
              onChangeText={setYear}
              keyboardType="number-pad"
              maxLength={4}
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
              blurOnSubmit={false}
            />
          )}
          <Input
            ref={emailRef}
            placeholder="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="username"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            blurOnSubmit={false}
          />
          <Input
            ref={passwordRef}
            placeholder="Password (8+ chars, upper, lower & a number)"
            value={password}
            onChangeText={setPassword}
            password
            autoComplete="password-new"
            // Native bug-hunt finding (Aug 2026): textContentType="newPassword"
            // triggers iOS's "Use Strong Password?" suggestion sheet, and
            // dismissing it with an outside tap (the natural next action —
            // tapping a checkbox or the submit button) can desync the native
            // UITextField's buffer from React state, silently truncating the
            // typed password down to just the last keystroke. "password"
            // (same as the working Sign In field) skips that suggestion UI
            // entirely, trading a minor nicety for not corrupting the field.
            textContentType="password"
            returnKeyType={ageGroup === 'below18' ? 'next' : 'done'}
            onSubmitEditing={() => (ageGroup === 'below18' ? codeRef.current?.focus() : submit())}
            blurOnSubmit={ageGroup !== 'below18'}
          />
          {ageGroup === 'below18' && (
            <>
              <Input
                ref={codeRef}
                placeholder="Guardian code (optional)"
                value={code}
                onChangeText={(t) => setCode(t.toUpperCase())}
                autoCapitalize="characters"
                maxLength={10}
                returnKeyType="done"
                onSubmitEditing={submit}
              />
              <Text variant="muted" style={{ fontSize: 11.5, marginTop: -8, marginBottom: 4, textAlign: 'center' }}>
                Have a code from a parent or guardian? Enter it to link your account. Leave blank for a fully private account.
              </Text>
            </>
          )}

          <Pressable
            onPress={() => setAgreed((a) => !a)}
            onPressIn={agreeScale.onPressIn}
            onPressOut={agreeScale.onPressOut}
          >
            <Animated.View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, alignSelf: 'flex-start', transform: [{ scale: agreeScale.scale }] }}>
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
            </Animated.View>
          </Pressable>

          <Pressable
            onPress={() => setDataConsent((c) => !c)}
            onPressIn={dataConsentScale.onPressIn}
            onPressOut={dataConsentScale.onPressOut}
          >
            <Animated.View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 10, alignSelf: 'flex-start', transform: [{ scale: dataConsentScale.scale }] }}>
              <View style={{
                width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, marginTop: 1,
                borderColor: dataConsent ? palette.accent : palette.border,
                backgroundColor: dataConsent ? palette.accent : 'transparent',
                alignItems: 'center', justifyContent: 'center',
              }}>
                {dataConsent && <Icon name="check-sm" size={12} color={palette.accentInk} strokeWidth={2.4} />}
              </View>
              <Text style={{ flex: 1, fontSize: 12.5, color: palette.textMuted, lineHeight: 18 }}>
                I consent to the collection and use of my data as described in the Privacy Policy.
              </Text>
            </Animated.View>
          </Pressable>

          <ErrorText>{error}</ErrorText>
          {info ? <Text style={{ color: palette.good, fontSize: 13, marginTop: 4 }}>{info}</Text> : null}

          <Button
            title="Create account"
            onPress={submit}
            loading={busy}
            disabled={!agreed || !dataConsent}
            style={{ marginTop: 8 }}
          />
          <Button title="Already have an account? Sign in" variant="ghost" onPress={() => router.replace('/auth/signin')} />

          <View style={{ marginTop: 12 }}>
            <BackButton onPress={() => router.back()} />
          </View>
        </View>
      </ScrollView>
    </ScreenEnter>
  );
}

// AgeGroupToggleButton — extracted out of the age-group .map() above so
// each button gets its own usePressScale() instance. styles.toggleBtn's
// flex:1 stays on the outer Pressable so the two-button row's even split is
// unaffected — same reasoning as Button's fullWidth/web box-sizing comment
// in lib/ui.tsx.
function AgeGroupToggleButton({
  group,
  active,
  onPress,
}: {
  group: AgeGroup;
  active: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} style={styles.toggleBtnHit}>
      <Animated.View
        style={[
          styles.toggleBtn,
          { borderColor: active ? palette.accent : palette.border, backgroundColor: active ? palette.accent : 'transparent' },
          { transform: [{ scale }] },
        ]}
      >
        <Text style={{ fontSize: 13.5, fontWeight: '700', color: active ? palette.accentInk : palette.text }}>
          {group === 'below18' ? 'Below 18' : 'Above 18'}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', alignItems: 'center' },
  toggleRow: { flexDirection: 'row', gap: 8, marginBottom: 16, width: '100%' },
  // toggleBtnHit keeps the flex:1 even-split sizing on the Pressable itself;
  // toggleBtn's remaining visual styling now lives on AgeGroupToggleButton's
  // inner Animated.View alongside the press-scale transform.
  toggleBtnHit: { flex: 1 },
  toggleBtn: { borderWidth: 1.5, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
});
