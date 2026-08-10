// ============================================================================
// app/auth/index.tsx — the entry screen.
// ----------------------------------------------------------------------------
// First screen a signed-out user sees. Two paths, no "skip" (the spec removed
// guest access). Age no longer gates entry — it's asked inside Sign Up
// instead, since it only matters for account creation (minor protections,
// guardian linking), never for signing into an account that already exists.
// Routing:
//   Sign In -> /auth/signin  (email + password, works for any account)
//   Sign Up -> /auth/signup  (Above 18 / Below 18 toggle inside)
// ============================================================================

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { AuthBackdrop } from '../../lib/AuthBackdrop';
import { ScreenEnter } from '../../lib/ScreenEnter';

export default function AuthEntry() {
  const { palette } = useTheme();
  const router = useRouter();

  return (
    <ScreenEnter style={{ alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: palette.bg }}>
      <AuthBackdrop />
      <View style={styles.inner}>
        <Logo size={56} />
        <Text variant="title" style={{ fontSize: 30, marginTop: 16, textAlign: 'center' }}>
          Équilibre
        </Text>
        <Text variant="muted" style={{ textAlign: 'center', marginTop: 8, marginBottom: 32 }}>
          Private, judgment-free. Your progress stays yours.
        </Text>

        <Button title="Sign in" onPress={() => router.push('/auth/signin')} />
        <Button title="Sign up" variant="ghost" onPress={() => router.push('/auth/signup')} />
      </View>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', alignItems: 'center' },
});
