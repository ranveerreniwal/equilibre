// ============================================================================
// app/_layout.tsx — root layout, theme + session gate.
// ----------------------------------------------------------------------------
// Wraps everything in ThemeProvider, then watches the Supabase session.
// Signed-in users are sent to /tabs; signed-out users to /auth.
//
// Expo Router requires the Root Layout to mount a navigator on its very
// first render, before any navigation is attempted — otherwise you get
// "Attempted to navigate before mounting the Root Layout component." That
// means the navigator must NEVER be conditionally left out of the tree (not
// for font-loading, not for the session check): it renders unconditionally
// from frame one, with loading state as an opaque overlay ON TOP of it, and
// <Redirect/> only enters the tree after the first paint (via
// requestAnimationFrame) once fonts + session are both resolved.
//
// Root-level <Stack/> (not <Slot/>): auth/onboarding/tabs are its top-level
// screens, and so are the ~19 detail/action screens (pet, tobacco, audio,
// journal, etc.) that live as sibling files here rather than inside
// app/tabs/ — they need real push/back history, which a Stack provides and
// the flat Tabs navigator (a tab switch, not a stack push) does not.
// ============================================================================

import React, { useEffect, useState, useCallback, createContext, useContext } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { Stack, Redirect, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import { ThemeProvider, useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { scheduleInactivityNudge, registerPushToken } from '../lib/notifications';
import { identifyUser, resetAnalyticsIdentity } from '../lib/analytics';
import { CrisisAccess } from '../lib/CrisisAccess';
import { LevelUpOverlay } from '../lib/LevelUpOverlay';
import { BadgeUnlockOverlay } from '../lib/BadgeUnlockOverlay';
import { DoomscrollGuard } from '../lib/DoomscrollGuard';
import { OfflineBanner } from '../lib/OfflineBanner';
import { CamouflageOverlay } from '../lib/CamouflageOverlay';
import { AppLockGate } from '../lib/AppLockGate';
import { SecurityWarningBanner } from '../lib/SecurityWarningBanner';
import { DataConsentGate } from '../lib/DataConsentGate';
import { ErrorBoundary } from '../lib/ErrorBoundary';
import { Logo } from '../lib/Logo';
import { needsMfaChallenge } from '../lib/mfa';
import { checkMinVersion } from '../lib/versionGate';
import { initCrashReporter, installGlobalErrorHandler } from '../lib/crashReporter';
import { initOfflineQueue } from '../lib/offlineQueue';
import { colors, typography } from '../lib/theme';
import type { Session } from '@supabase/supabase-js';

// Runs once at module load, before any component mounts — the global
// handler needs to be in place before anything else has a chance to throw.
initCrashReporter();
installGlobalErrorHandler();
initOfflineQueue();

// Lets app/onboarding.tsx tell the Gate directly "focus_areas is saved now"
// the instant it finishes, instead of the Gate only finding out on the next
// sign-in event — needsOnboarding below is otherwise only recomputed when
// `session` changes, so without this, finishing onboarding immediately
// bounced back to /onboarding (Gate still held the stale `true` from before
// the save) even though the save itself succeeded.
const OnboardingDoneContext = createContext<() => void>(() => {});
export function useMarkOnboardingDone() {
  return useContext(OnboardingDoneContext);
}

// Same reasoning, for app/auth/mfa-challenge.tsx: flips needsMfa to false
// the instant a challenge is verified, instead of waiting for the next
// `session` change (there isn't one — the session was already real at
// aal1, verifying just raises it to aal2).
const MfaDoneContext = createContext<() => void>(() => {});
export function useMarkMfaDone() {
  return useContext(MfaDoneContext);
}

function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { palette } = useTheme();
  const segments = useSegments();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | null>(null);
  const [needsMfa, setNeedsMfa] = useState<boolean | null>(null);
  const [paintedOnce, setPaintedOnce] = useState(false);
  const [needsUpdate, setNeedsUpdate] = useState(false);

  // Runs regardless of session (signed-out installs need to be caught too),
  // once per cold start. Best-effort — see versionGate.ts's own comment.
  useEffect(() => { checkMinVersion().then(setNeedsUpdate); }, []);

  // Let Slot commit at least one real frame before anything tries to redirect.
  useEffect(() => {
    const id = requestAnimationFrame(() => setPaintedOnce(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    // No .catch() here used to mean a network error or corrupt storage left
    // `checking` stuck at true forever — the app hangs on the loading
    // overlay with no recovery. Falling back to "no session" on failure at
    // least gets the user to the sign-in screen instead of a dead splash.
    supabase.auth.getSession()
      .then(({ data }) => {
        setSession(data.session);
        setChecking(false);
        // Cold-start coverage for an already-signed-in, already-granted
        // user — see the onAuthStateChange listener below for why this
        // isn't relied on alone.
        if (data.session?.user?.id) registerPushToken().catch(() => {});
      })
      .catch(() => {
        setSession(null);
        setChecking(false);
      });
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      setSession(s);
      // Identified by Supabase's own opaque user id — see lib/analytics.ts's
      // header for what this app does and doesn't ever send.
      if (s?.user?.id) identifyUser(s.user.id);
      else if (e === 'SIGNED_OUT') resetAnalyticsIdentity();
      // Opportunistic, best-effort re-registration for an already-granted
      // user on every real auth-state transition (sign-in, token refresh,
      // etc.) — register_push_token upserts on (user_id, token), so
      // calling it more than once for the same token is harmless. Cold
      // start is covered separately below (getSession().then()), since
      // this listener's own initial fire isn't guaranteed across every
      // supabase-js version.
      if (s?.user?.id) registerPushToken().catch(() => {});
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // 2FA: a password sign-in alone only reaches 'aal1' when a verified TOTP
  // factor exists — the session is real but not fully authenticated until
  // an MFA challenge is passed. Checked independently of onboarding so it
  // gates BEFORE onboarding/tabs, not alongside them.
  useEffect(() => {
    if (!session) {
      setNeedsMfa(null);
      return;
    }
    let cancelled = false;
    needsMfaChallenge().then((v) => { if (!cancelled) setNeedsMfa(v); });
    return () => { cancelled = true; };
  }, [session]);

  // Once signed in, check whether onboarding (focus_areas) is done — this is
  // what decides /onboarding vs /tabs, separate from the auth check above.
  useEffect(() => {
    if (!session) {
      setNeedsOnboarding(null);
      return;
    }
    let cancelled = false;
    // Supabase's query builder returns a PromiseLike (thenable), not a full
    // Promise, so it has no .catch() of its own — the two-argument .then()
    // form below is the PromiseLike-compatible way to still handle failure.
    supabase
      .from('profiles')
      .select('focus_areas')
      .eq('id', session.user.id)
      .single()
      .then(
        ({ data }) => {
          if (!cancelled) setNeedsOnboarding(!data?.focus_areas);
        },
        () => {
          // Same failure-mode fix as above: an unhandled rejection here left
          // needsOnboarding stuck at null forever, trapping a signed-in user
          // on the loading overlay. Falling back to "onboarding done" is the
          // safer default — worst case they land on /tabs and can navigate
          // to onboarding-gated features manually, rather than being stuck
          // with no way into the app at all.
          if (!cancelled) setNeedsOnboarding(false);
        },
      );
    return () => { cancelled = true; };
  }, [session]);

  // "App opened" signal for the gone-quiet nudge — reschedules it another
  // INACTIVITY_DAYS out every time someone signs in / the app cold-starts
  // signed in, so it only ever fires if they truly don't come back.
  useEffect(() => {
    if (session) scheduleInactivityNudge();
  }, [session]);

  const markOnboardingDone = useCallback(() => setNeedsOnboarding(false), []);
  const markMfaDone = useCallback(() => setNeedsMfa(false), []);

  const inAuth = segments[0] === 'auth';
  const inOnboarding = segments[0] === 'onboarding';
  // Routes that must render for a signed-out visitor: the signup form links
  // to Terms/Privacy before an account exists (confirmed live — tapping
  // either from app/auth/signup.tsx bounced a signed-out visitor to the
  // generic auth landing screen instead of the actual document), and About/
  // Support are the pre-signup "what is this app" / crisis-helplines pages
  // — Support in particular must never require an account, since someone
  // reaching for a helpline shouldn't be blocked by a login wall.
  // expo-router now types `useSegments()` as a literal tuple derived from
  // the route tree, so indexing a second segment errors at compile time even
  // though deeper routes like auth/mfa-challenge genuinely produce one at
  // runtime — widen to a plain string array.
  const segmentsArr = segments as string[];
  const inPublicRoute = ['terms', 'privacy', 'about', 'support'].includes(segmentsArr[0] ?? '');
  const inMfaChallenge = segmentsArr[0] === 'auth' && segmentsArr[1] === 'mfa-challenge';
  // Establishing a password-recovery session on this screen makes `session`
  // real (same auth state the rest of the app watches) — without this
  // exception, the very next redirect check below would yank the user to
  // /tabs before they ever saw the "set new password" form.
  const inPasswordReset = segmentsArr[0] === 'auth' && segmentsArr[1] === 'reset-password';
  const canRedirect =
    fontsReady && !checking && paintedOnce && (!session || (needsMfa !== null && (needsMfa || needsOnboarding !== null)));
  const showOverlay = !canRedirect;

  return (
    <OnboardingDoneContext.Provider value={markOnboardingDone}>
    <MfaDoneContext.Provider value={markMfaDone}>
      <View nativeID="eq-root-bg" style={{ flex: 1, backgroundColor: palette.bg }}>
        <Stack screenOptions={{ headerShown: false }} />
        {needsUpdate ? (
          <View style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: colors.cream, padding: 32 }]}>
            <Text style={{ fontSize: 40, marginBottom: 12 }}>⬆️</Text>
            <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 22, color: colors.ink, textAlign: 'center', marginBottom: 8 }}>
              Update required
            </Text>
            <Text style={{ fontSize: 14, color: colors.mauve, textAlign: 'center', lineHeight: 20 }}>
              This version of Équilibre is no longer supported. Please update to the latest version to continue.
            </Text>
          </View>
        ) : showOverlay && (
          <View style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: palette.bg }]}>
            <Logo size={56} />
            <ActivityIndicator color={palette.accent} size="small" style={{ marginTop: 22 }} />
          </View>
        )}
        {canRedirect && !session && !inAuth && !inPublicRoute && <Redirect href="/auth" />}
        {canRedirect && session && needsMfa && !inMfaChallenge && <Redirect href="/auth/mfa-challenge" />}
        {canRedirect && session && !needsMfa && needsOnboarding && !inOnboarding && <Redirect href="/onboarding" />}
        {canRedirect && session && !needsMfa && needsOnboarding === false && (inAuth || inOnboarding) && !inPasswordReset && <Redirect href="/tabs" />}
        {/* Every screen, always — no login gate, no per-screen wiring. */}
        <CrisisAccess />
        <LevelUpOverlay />
        <BadgeUnlockOverlay />
        <DoomscrollGuard />
        <OfflineBanner />
        <DataConsentGate />
        <CamouflageOverlay />
        <AppLockGate />
        <SecurityWarningBanner />
      </View>
    </MfaDoneContext.Provider>
    </OnboardingDoneContext.Provider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'Fraunces-Regular': require('../assets/fonts/Fraunces-Regular.ttf'),
    'Fraunces-Medium': require('../assets/fonts/Fraunces-Medium.ttf'),
    'Fraunces-SemiBold': require('../assets/fonts/Fraunces-SemiBold.ttf'),
    'PlusJakartaSans-Regular': require('../assets/fonts/PlusJakartaSans-Regular.ttf'),
    'PlusJakartaSans-Medium': require('../assets/fonts/PlusJakartaSans-Medium.ttf'),
    'PlusJakartaSans-SemiBold': require('../assets/fonts/PlusJakartaSans-SemiBold.ttf'),
    'PlusJakartaSans-Bold': require('../assets/fonts/PlusJakartaSans-Bold.ttf'),
    'IBMPlexMono-Regular': require('../assets/fonts/IBMPlexMono-Regular.ttf'),
    'IBMPlexMono-Medium': require('../assets/fonts/IBMPlexMono-Medium.ttf'),
  });

  // L18: a font failing to load was silently ignored — the app still
  // renders (with system fonts, via fontsReady={fontsLoaded||!!fontError}
  // below), which is the right user-facing behavior, but the failure itself
  // was invisible even in dev tooling. Just logging it, not blocking render.
  if (fontError) {
    console.error('[fonts] failed to load custom fonts', fontError);
  }

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <Gate fontsReady={fontsLoaded || !!fontError} />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: 'center', justifyContent: 'center' },
});
