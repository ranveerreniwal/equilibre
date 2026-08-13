// ============================================================================
// lib/ScreenEnter.tsx — a subtle fade + slide-up entrance for a screen's main
// content, the "Spotify-like" polish of content easing in instead of
// snapping into place on mount.
// ----------------------------------------------------------------------------
// Deliberately just this one small thing, not a screen-transition library:
// React Navigation's Stack already gives pushed screens a native slide
// transition for free, but the 6 bottom-tab screens (Home, Mind, Study,
// Pets, Community, You) have NO transition at all on tab switch — an
// instant content swap. Wrapping a screen's body in <ScreenEnter> gives it
// the same subtle motion regardless of whether it arrived via a tab switch
// or a stack push, so the whole app reads as consistently "alive."
//
// Plain Animated (same house style as Button/useFeedback/LevelUpOverlay),
// useNativeDriver, no new dependency. NOT used inside a react-native
// <Modal> — see lib/usePrompt.tsx's header for why that combination is
// specifically unsafe in this codebase.
//
// `style` (theme-driven background) is applied to a plain, non-animated
// outer View, NOT merged into the Animated.View below. Beta-testing finding
// (Aug 2026): on web, an Animated.View using useNativeDriver:true patches
// its animated keys (opacity/transform) imperatively and can leave a
// merged static key like backgroundColor frozen at whatever value was
// present when the animation attached — surfaced as tab screens staying
// stuck in the wrong theme background on a direct deep link to a
// non-initial tab, even though ThemeContext itself had already resolved
// correctly. A plain View has no native-driver attachment, so it always
// re-renders backgroundColor normally.
// ============================================================================

import React, { useEffect, useRef } from 'react';
import { Animated, View, ViewStyle } from 'react-native';

export function ScreenEnter({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(14)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, friction: 9, tension: 60, useNativeDriver: true }),
    ]).start();
    // Mount-once entrance — deliberately no dependency on `opacity`/
    // `translateY` themselves (those are stable refs) and no re-trigger on
    // re-render, only on the screen actually mounting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={[{ flex: 1 }, style]}>
      <Animated.View style={{ flex: 1, opacity, transform: [{ translateY }] }}>
        {children}
      </Animated.View>
    </View>
  );
}
