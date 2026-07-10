// ============================================================================
// lib/Placeholder.tsx — a temporary, honest "coming soon" screen.
// ----------------------------------------------------------------------------
// Used for tabs/screens whose real implementation is scheduled in a later
// build chunk. It is intentionally minimal and clearly labeled so it can't be
// mistaken for a finished feature. Each will be replaced wholesale.
// ============================================================================

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from './ThemeProvider';
import { Text, Button } from './ui';

export function Placeholder({ title, note }: { title: string; note?: string }) {
  const { palette } = useTheme();
  const router = useRouter();
  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg }]}>
      <Text variant="title" style={{ textAlign: 'center' }}>{title}</Text>
      <Text variant="muted" style={{ textAlign: 'center', marginTop: 8 }}>
        {note ?? 'This screen is being built next.'}
      </Text>
      {router.canGoBack() ? (
        <Button title="Back" variant="ghost" onPress={() => router.back()} style={{ marginTop: 20 }} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
