// ============================================================================
// lib/OfflineBanner.tsx — mounted once at the app root (app/_layout.tsx),
// same pattern as CrisisAccess/LevelUpOverlay/DoomscrollGuard: renders on
// every screen with no per-screen wiring. Shows a quiet top banner the
// instant lib/offlineStatus.ts detects a network-layer failure, and hides
// itself the instant a request succeeds again — no manual dismiss needed.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text } from './ui';
import { isOffline, onOfflineChange } from './offlineStatus';

export function OfflineBanner() {
  const { palette } = useTheme();
  const [offline, setOffline] = useState(isOffline());

  useEffect(() => onOfflineChange(setOffline), []);

  if (!offline) return null;

  return (
    <View style={[styles.banner, { backgroundColor: palette.danger }]} pointerEvents="none">
      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', textAlign: 'center' }}>
        You're offline — anything that saves to your account (XP, streaks, journal, community) will resume once you're back online.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 50,
    paddingBottom: 10,
    paddingHorizontal: 20,
    zIndex: 200,
  },
});
