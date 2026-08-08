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
  // Beta feedback ("could use more animation"): this toast only ever faded —
  // used at nearly every XP award/save/error in the app, so a small entry
  // pop here reaches all of them at once. translateY starts slightly above
  // rest position and springs down as it fades in, instead of a flat fade.
  const translateY = useRef(new Animated.Value(-8)).current;

  const show = useCallback((message: string, k: Kind = 'info') => {
    setMsg(message);
    setKind(k);
    // Single choke point: nearly every XP award, save, and error in the app
    // already flows through show('...', 'success'|'error') — this covers
    // all of them with one change instead of a haptics call at each site.
    if (k === 'success') haptics.success();
    else if (k === 'error') haptics.warning();
    translateY.setValue(-8);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, friction: 6, tension: 150, useNativeDriver: true }),
    ]).start();
    Animated.sequence([
      Animated.delay(1980),
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start(() => setMsg(null));
  }, [opacity, translateY]);

  const Feedback = useCallback(() => {
    const { palette } = useTheme();
    if (!msg) return null;
    const bg =
      kind === 'success' ? palette.good : kind === 'error' ? palette.danger : palette.accent;
    return (
      <Animated.View style={[styles.banner, { backgroundColor: bg, opacity, transform: [{ translateY }] }]}>
        <Animated.Text style={styles.text}>{msg}</Animated.Text>
      </Animated.View>
    );
  }, [msg, kind, opacity, translateY]);

  return { show, Feedback };
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    // Every screen using this toast shares the same paddingTop:60 + ~38pt
    // back-button/header-row convention — top:50 (confirmed live, e.g. on
    // friends.tsx) sat right on top of that row, covering the Back button
    // and clipping into the status bar. 110 clears the header on all 27
    // screens that render <Feedback/>.
    top: 110,
    left: 20,
    right: 20,
    padding: 14,
    borderRadius: 12,
    zIndex: 100,
    alignItems: 'center',
  },
  text: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
