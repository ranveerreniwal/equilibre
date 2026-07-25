// ============================================================================
// app/auth/index.tsx — the age-gate entry screen.
// ----------------------------------------------------------------------------
// First screen a signed-out user sees. Two paths, no "skip" (the spec removed
// guest access). Routing:
//   Under 18 -> /auth/minor  (then choose code-link or private email)
//   18+      -> /auth/adult  (login / signup / forgot)
// ============================================================================

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Button } from '../../lib/ui';
import { Logo } from '../../lib/Logo';
import { AuthBackdrop } from '../../lib/AuthBackdrop';

export default function AgeGate() {
  const { palette } = useTheme();
  const router = useRouter();

  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg }]}>
      <AuthBackdrop />
      <View style={styles.inner}>
        <Logo size={56} />
        <Text variant="title" style={{ fontSize: 30, marginTop: 16, textAlign: 'center' }}>
          Équilibre
        </Text>
        <Text variant="muted" style={{ textAlign: 'center', marginTop: 8, marginBottom: 32 }}>
          Private, judgment-free. Your progress stays yours.
        </Text>

        <Text style={{ textAlign: 'center', marginBottom: 16, fontWeight: '600' }}>
          How old are you?
        </Text>

        <Button title="Under 18" onPress={() => router.push('/auth/minor')} />
        <Button title="18 and above" variant="ghost" onPress={() => router.push('/auth/adult')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', maxWidth: 360, alignItems: 'center' },
});
