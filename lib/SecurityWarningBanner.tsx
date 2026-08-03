// ============================================================================
// lib/SecurityWarningBanner.tsx — mounted once at the app root (app/_layout.
// tsx), same pattern as OfflineBanner/CrisisAccess. Checks once on mount
// (lib/security.ts — a no-op in dev builds) and shows a dismissible warning
// if the device looks jailbroken/rooted or has a debugger/hook attached.
// ----------------------------------------------------------------------------
// Dismiss is per-app-launch, not persisted — this is a security notice, not
// a preference; it should be able to say something again next time the app
// opens rather than being silenced forever after one tap.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { useTheme } from './ThemeProvider';
import { Text } from './ui';
import { checkDeviceSecurity } from './security';

export function SecurityWarningBanner() {
  const { palette } = useTheme();
  const [flagged, setFlagged] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const result = checkDeviceSecurity();
    if (result && (result.jailbroken || result.hookDetected)) setFlagged(true);
  }, []);

  if (!flagged || dismissed) return null;

  return (
    <View style={[styles.banner, { backgroundColor: palette.danger }]}>
      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', flex: 1 }}>
        This device appears to be jailbroken or modified — Quick Hide and PIN Lock may not fully protect your data here.
      </Text>
      <Pressable onPress={() => setDismissed(true)} hitSlop={10}>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>×</Text>
      </Pressable>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 210,
  },
});
