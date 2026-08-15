// ============================================================================
// lib/recovery/MilestoneCelebration.tsx — a real celebration moment for the
// tracker-specific recovery milestones (Tobacco/Alcohol/Vaping/Screen-time),
// which previously had none: crossing "carbon monoxide back to normal" just
// silently swapped a line of text next time you happened to open the screen.
// ----------------------------------------------------------------------------
// Deliberately NOT routed through lib/badgeUnlockBus.ts's global, full-screen
// BadgeUnlockOverlay — these fire far more often than an account-level badge
// (Tobacco alone has 7 reachable ones, several within the first day of a
// streak), so a modal takeover for every one would read as spammy rather
// than special. This is a contained, in-card moment instead: same plain
// Animated house style (spring scale + glow + a haptic buzz) as the rest of
// this app's celebration moments, just scoped to where the milestone status
// line already lives.
//
// Same "never on first mount" convention as Tile's progress pulse and
// CheckItem's checkmark pop (lib/ui.tsx) — opening the screen with an
// existing 45-day streak shouldn't retroactively celebrate a milestone
// crossed days ago; only a genuine live transition while you're looking at
// it should animate.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import { Text, Mini } from '../ui';
import { Icon } from '../icons';
import { useTheme } from '../ThemeProvider';
import { haptics } from '../haptics';

export function useMilestoneCelebration(reachedId: string | null | undefined): boolean {
  const [celebrating, setCelebrating] = useState(false);
  const prevId = useRef<string | null | undefined>(undefined);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      prevId.current = reachedId;
      return;
    }
    if (reachedId && reachedId !== prevId.current) {
      setCelebrating(true);
      haptics.success();
      const t = setTimeout(() => setCelebrating(false), 2600);
      prevId.current = reachedId;
      return () => clearTimeout(t);
    }
    prevId.current = reachedId;
  }, [reachedId]);

  return celebrating;
}

export function MilestoneCelebrationBanner({ visible, label, style }: { visible: boolean; label: string; style?: object }) {
  const { palette } = useTheme();
  const scale = useRef(new Animated.Value(0.85)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 6, tension: 120, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.sequence([
          Animated.timing(glow, { toValue: 1, duration: 350, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(glow, { toValue: 0, duration: 900, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        ]),
      ]).start();
    } else {
      opacity.setValue(0);
      scale.setValue(0.85);
      glow.setValue(0);
    }
  }, [visible, scale, opacity, glow]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.wrap,
        {
          opacity,
          transform: [{ scale }],
          backgroundColor: palette.surfaceAlt,
          borderColor: palette.accent,
          shadowColor: palette.accent,
          shadowOpacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.55] }),
        },
        style,
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: palette.accent }]}>
        <Icon name="sparkle" size={16} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Mini style={{ color: palette.accent, fontWeight: '700' }}>Milestone reached</Mini>
        <Text style={{ color: palette.text, fontSize: 13, lineHeight: 18, marginTop: 1 }}>{label}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginTop: 10,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
