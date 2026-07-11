// ============================================================================
// app/_layout.tsx — root layout, theme + session gate.
// ----------------------------------------------------------------------------
// Wraps everything in ThemeProvider, then watches the Supabase session.
// Signed-in users are sent to /tabs; signed-out users to /auth.
//
// Expo Router requires the Root Layout to mount a <Slot/> (or other
// navigator) on its very first render, before any navigation is attempted —
// otherwise you get "Attempted to navigate before mounting the Root Layout
// component." That means <Slot/> must NEVER be conditionally left out of the
// tree (not for font-loading, not for the session check): it renders
// unconditionally from frame one, with loading state as an opaque overlay ON
// TOP of it, and <Redirect/> only enters the tree after the first paint
// (via requestAnimationFrame) once fonts + session are both resolved.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { Slot, Redirect, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import { ThemeProvider, useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import type { Session } from '@supabase/supabase-js';

function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { palette } = useTheme();
  const segments = useSegments();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | null>(null);
  const [paintedOnce, setPaintedOnce] = useState(false);

  // Let Slot commit at least one real frame before anything tries to redirect.
  useEffect(() => {
    const id = requestAnimationFrame(() => setPaintedOnce(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      console.log('[DIAG Gate] initial getSession', { hasSession: !!data.session, userId: data.session?.user?.id });
      setSession(data.session);
      setChecking(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      console.log('[DIAG Gate] onAuthStateChange', { event, hasSession: !!s, userId: s?.user?.id });
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Once signed in, check whether onboarding (focus_areas) is done — this is
  // what decides /onboarding vs /tabs, separate from the auth check above.
  useEffect(() => {
    if (!session) {
      setNeedsOnboarding(null);
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('focus_areas')
      .eq('id', session.user.id)
      .single()
      .then(({ data, error }) => {
        console.log('[DIAG Gate] profile/onboarding query', { data, error: error?.message, code: (error as any)?.code });
        if (!cancelled) setNeedsOnboarding(!data?.focus_areas);
      });
    return () => { cancelled = true; };
  }, [session]);

  const inAuth = segments[0] === 'auth';
  const inTabs = segments[0] === 'tabs';
  const inOnboarding = segments[0] === 'onboarding';
  const canRedirect =
    fontsReady && !checking && paintedOnce && (!session || needsOnboarding !== null);
  const showOverlay = !canRedirect;

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <Slot />
      {showOverlay && (
        <View style={[StyleSheet.absoluteFillObject, styles.overlay, { backgroundColor: palette.bg }]}>
          <ActivityIndicator color={palette.accent} size="large" />
        </View>
      )}
      {canRedirect && !session && !inAuth && <Redirect href="/auth" />}
      {canRedirect && session && needsOnboarding && !inOnboarding && <Redirect href="/onboarding" />}
      {canRedirect && session && needsOnboarding === false && !inTabs && <Redirect href="/tabs" />}
    </View>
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

  return (
    <ThemeProvider>
      <Gate fontsReady={fontsLoaded || !!fontError} />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: 'center', justifyContent: 'center' },
});
