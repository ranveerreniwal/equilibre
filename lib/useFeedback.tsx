// ============================================================================
// lib/useFeedback.tsx — a tiny inline feedback banner.
// ----------------------------------------------------------------------------
// Screens call show('+10 XP', 'success') to flash a themed banner that
// auto-dismisses. Kept inline (not a global toast) to avoid extra navigation
// dependencies; render <Feedback/> near the top of a screen and drive it with
// the returned controller.
// ============================================================================

import React, { useCallback, useRef, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useTheme } from './ThemeProvider';
import { haptics } from './haptics';

type Kind = 'success' | 'error' | 'info';

export function useFeedback() {
  const [msg, setMsg] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('info');
  const opacity = useRef(new Animated.Value(0)).current;

  const show = useCallback((message: string, k: Kind = 'info') => {
    setMsg(message);
    setKind(k);
    // Single choke point: nearly every XP award, save, and error in the app
    // already flows through show('...', 'success'|'error') — this covers
    // all of them with one change instead of a haptics call at each site.
    if (k === 'success') haptics.success();
    else if (k === 'error') haptics.warning();
    Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.delay(1800),
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start(() => setMsg(null));
  }, [opacity]);

  const Feedback = useCallback(() => {
    const { palette } = useTheme();
    if (!msg) return null;
    const bg =
      kind === 'success' ? palette.good : kind === 'error' ? palette.danger : palette.accent;
    return (
      <Animated.View style={[styles.banner, { backgroundColor: bg, opacity }]}>
        <Animated.Text style={styles.text}>{msg}</Animated.Text>
      </Animated.View>
    );
  }, [msg, kind, opacity]);

  return { show, Feedback };
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 50,
    left: 20,
    right: 20,
    padding: 14,
    borderRadius: 12,
    zIndex: 100,
    alignItems: 'center',
  },
  text: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
