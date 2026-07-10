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
import { Slot, useRouter, useSegments } from 'expo-router';
import { ThemeProvider, useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import type { Session } from '@supabase/supabase-js';

function Gate() {
  const { palette } = useTheme();
  const router = useRouter();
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

  useEffect(() => {
    if (checking) return;
    const inAuth = segments[0] === 'auth';
    if (!session && !inAuth) router.replace('/auth');
    if (session && inAuth) router.replace('/tabs');
  }, [session, checking, segments, router]);

  if (checking) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.bg }}>
        <ActivityIndicator color={palette.accent} size="large" />
      </View>
    );
  }
  return <Slot />;
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <Gate />
    </ThemeProvider>
  );
}
