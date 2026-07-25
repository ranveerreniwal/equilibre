// ============================================================================
// lib/AuthBackdrop.tsx — soft decorative background for the pre-login screens
// (age gate, adult/minor auth, password reset).
// ----------------------------------------------------------------------------
// On a phone, the existing maxWidth: 360 centered card fills almost the whole
// screen, so there's no visible "around it." On a wide web browser (checked
// live at 1440px), that same card floats as a small island in a sea of flat
// background color — the centered-card pattern itself is right (Notion,
// Linear, Duolingo's own web sign-in all do the same), but empty flat color
// around it reads as unfinished rather than designed. This adds a few large,
// soft, low-opacity brand-color circles behind the content so the page has
// some intentional visual weight, the way Headspace/Calm's web auth pages do.
//
// Web-only (Platform.OS === 'web') and pointerEvents="none" — purely
// cosmetic, zero behavior change on native, and never intercepts a tap meant
// for the real content in front of it.
// ============================================================================

import React from 'react';
import { View, Platform, StyleSheet } from 'react-native';
import { useTheme } from './ThemeProvider';

export function AuthBackdrop() {
  const { palette } = useTheme();
  if (Platform.OS !== 'web') return null;

  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <View style={[styles.blob, { top: '-12%', left: '-10%', width: 520, height: 520, backgroundColor: palette.accent, opacity: 0.08 }]} />
      <View style={[styles.blob, { bottom: '-16%', right: '-8%', width: 620, height: 620, backgroundColor: palette.accent, opacity: 0.06 }]} />
      <View style={[styles.blob, { top: '30%', right: '-14%', width: 360, height: 360, backgroundColor: palette.accent, opacity: 0.05 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  blob: {
    position: 'absolute',
    borderRadius: 9999,
  },
});
