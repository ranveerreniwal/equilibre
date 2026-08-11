// ============================================================================
// lib/BadgeUnlockOverlay.tsx — celebratory overlay for earning a badge.
// ----------------------------------------------------------------------------
// Mounted once at the app root (app/_layout.tsx), same pattern as
// lib/LevelUpOverlay.tsx and lib/CrisisAccess.tsx — no per-screen wiring.
// Driven by lib/badgeUnlockBus.ts's onBadgeUnlocked(), fired from the one
// choke point every badge-earning path already runs through
// (lib/badgeStats.ts's loadFullBadgeStats).
//
// Uses lottie-react-native (badge-unlock-burst.json — a 16-particle confetti
// burst in Équilibre's own rose/pink/gold palette, hand-authored and
// independently verified frame-by-frame with lottie-web under jsdom before
// ever touching the simulator). This is the one place in the app that reaches
// for Lottie instead of the house style's plain Animated + react-native-svg
// (see LevelUpOverlay's header) — confirmed via a real npx expo run:ios
// rebuild + simulator screenshot that lottie-react-native@7.3.8 renders
// correctly under this project's Fabric/New Architecture (newArchEnabled:
// true in app.json), unlike 6.7.2 which was tried first and produced
// tiny/mispositioned fragments (a documented, still-open Fabric compat gap
// in the 6.x line — see the CHANGELOG's 7.2.4 "fix ios new arch by declaring
// component for codegen" entry for the fix that likely landed between them).
// The badge glyph + name sit in plain RN Text on top of the burst, matching
// LevelUpOverlay's dimmed-modal-backdrop convention rather than a bespoke
// look.
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Pressable, Animated, StyleSheet } from 'react-native';
import LottieView from 'lottie-react-native';
import { Text } from './ui';
import { colors, typography } from './theme';
import { onBadgeUnlocked } from './badgeUnlockBus';
import { BadgeDef } from './badges';
import { useLocalState } from './localStore';
import { TONE_KEY, DEFAULT_TONE } from './trackers';
import { toneText } from './tone';
import { haptics } from './haptics';

const BURST_SIZE = 240;
const AUTO_DISMISS_MS = 2600;

export function BadgeUnlockOverlay() {
  const [badge, setBadge] = useState<BadgeDef | null>(null);
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.8)).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => onBadgeUnlocked((b) => { haptics.success(); setBadge(b); }), []);

  useEffect(() => {
    if (!badge) return;
    backdropOpacity.setValue(0);
    cardScale.setValue(0.8);
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.spring(cardScale, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
    ]).start();
    dismissTimer.current = setTimeout(close, AUTO_DISMISS_MS);
    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badge]);

  function close() {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    setBadge(null);
  }

  if (!badge) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={close}>
      <Pressable style={styles.overlay} onPress={close}>
        <Animated.View style={[styles.overlay, { opacity: backdropOpacity, justifyContent: 'center', alignItems: 'center' }]}>
          <Animated.View style={[styles.burstWrap, { transform: [{ scale: cardScale }] }]}>
            <LottieView
              source={require('../assets/lottie/badge-unlock-burst.json')}
              autoPlay
              loop={false}
              style={styles.burst}
            />
            <View style={styles.glyphWrap}>
              <Text style={{ fontSize: 40 }}>{badge.glyph}</Text>
            </View>
          </Animated.View>
          <Animated.View style={{ opacity: backdropOpacity, alignItems: 'center', marginTop: 4 }}>
            <Text style={{ fontFamily: typography.mono, fontSize: 11, letterSpacing: 1.5, color: 'rgba(255,255,255,.85)', textAlign: 'center', textTransform: 'uppercase' }}>
              Badge earned
            </Text>
            <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: colors.white, textAlign: 'center', marginTop: 4 }}>
              {badge.name}
            </Text>
            <Text style={{ fontFamily: typography.sans, fontSize: 13, color: 'rgba(255,255,255,.75)', textAlign: 'center', marginTop: 6, maxWidth: 260 }}>
              {toneText(toneState.tone, {
                gentle: 'Another small step, made real.',
                direct: "You earned that — it's on your record now.",
              })}
            </Text>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(26,14,20,.72)' },
  burstWrap: { width: BURST_SIZE, height: BURST_SIZE, alignItems: 'center', justifyContent: 'center' },
  burst: { width: BURST_SIZE, height: BURST_SIZE, position: 'absolute' },
  glyphWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
