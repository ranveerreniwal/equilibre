// ============================================================================
// app/_layout.tsx — root layout, theme + session gate.
// ----------------------------------------------------------------------------
// Wraps everything in ThemeProvider, then watches the Supabase session. While
// the initial session check runs we show a splash (the isAuthenticating guard
// from the spec, preventing a flash of the wrong screen). Signed-in users are
// sent to /tabs; signed-out users to /auth.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Slot, Redirect, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import { ThemeProvider, useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import type { Session } from '@supabase/supabase-js';

function Gate() {
  const { palette } = useTheme();
  const segments = useSegments();
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true); // isAuthenticating

  useEffect(() => {
    // Initial check.
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);
    });
    // Live updates (login, logout, silent refresh).
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (checking) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.bg }}>
        <ActivityIndicator color={palette.accent} size="large" />
      </View>
    );
  }

  // Declarative redirects — safe on first render even before the navigator
  // is fully ready, unlike an imperative router.replace() in a useEffect
  // (which left `/` unmatched and showed expo-router's "Unmatched Route").
  // Every cold launch/reload starts at the bare "/" (segments === []), which
  // has no route of its own — so both branches must redirect AWAY from
  // anywhere-but-their-target, not just away from each other's target, or a
  // signed-in user landing on "/" falls through to <Slot/> with nothing to
  // render.
  const inAuth = segments[0] === 'auth';
  const inTabs = segments[0] === 'tabs';
  if (!session && !inAuth) return <Redirect href="/auth" />;
  if (session && !inTabs) return <Redirect href="/tabs" />;

  return <Slot />;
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

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF6FA' }}>
        <ActivityIndicator color="#FF5C93" size="large" />
      </View>
    );
  }

  return (
    <ThemeProvider>
      <Gate />
    </ThemeProvider>
  );
}
