// ============================================================================
// app/checkin.tsx — the 60-second daily check-in.
// ----------------------------------------------------------------------------
// Three quick steps (spec): a mood range slider (1-10), a single goal picker,
// and a one-sentence reflection. Saving inserts a checkin, awards XP, and bumps
// the server-side streak, then shows a full "lesson complete"-style
// celebration (checkmark burst + the streak flame punching up to its new
// number) before routing home — the app's most frequent action deserved more
// than a toast, same house style as HatchModal/LevelUpOverlay (plain
// Animated API, no new dependency).
// ============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Modal, Animated, Easing, StyleSheet } from 'react-native';
import Slider from '@react-native-community/slider';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, ErrorText, BackButton, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { AnimatedFlame } from '../lib/AnimatedFlame';
import { colors, typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { saveCheckin, getCurrentStreak, XP } from '../lib/actions';
import { enqueueCheckin } from '../lib/offlineQueue';
import { isOffline } from '../lib/offlineStatus';
import { haptics } from '../lib/haptics';
import { useLocalState } from '../lib/localStore';
import { TONE_KEY, DEFAULT_TONE } from '../lib/trackers';
import { toneText } from '../lib/tone';
import { ScreenEnter } from '../lib/ScreenEnter';

const GOALS = ['Mindfulness', 'Fitness', 'Connection', 'Learning', 'Rest'];

interface Particle { angle: number; distance: number; size: number; delayMs: number; color: string; }
const BURST_COLORS = [colors.rose, colors.pink, colors.roseDeep, colors.good, colors.blushDeep];

function CelebrationBurst({ count }: { count: number }) {
  const particles = useMemo<Particle[]>(
    () => Array.from({ length: count }, () => ({
      angle: Math.random() * Math.PI * 2,
      distance: 70 + Math.random() * 60,
      size: 5 + Math.random() * 7,
      delayMs: Math.random() * 80,
      color: BURST_COLORS[Math.floor(Math.random() * BURST_COLORS.length)],
    })),
    [count],
  );
  const anims = useRef(particles.map(() => ({ t: new Animated.Value(0), opacity: new Animated.Value(0) }))).current;

  useEffect(() => {
    Animated.parallel(anims.map((a, i) => Animated.sequence([
      Animated.delay(particles[i].delayMs),
      Animated.parallel([
        Animated.timing(a.opacity, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(a.t, { toValue: 1, duration: 560, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.sequence([Animated.delay(280), Animated.timing(a.opacity, { toValue: 0, duration: 300, useNativeDriver: true })]),
      ]),
    ]))).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {particles.map((p, i) => {
        const a = anims[i];
        const x = a.t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(p.angle) * p.distance] });
        const y = a.t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(p.angle) * p.distance] });
        return (
          <Animated.View
            key={i}
            style={[
              styles.particle,
              { width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: p.color, opacity: a.opacity, transform: [{ translateX: x }, { translateY: y }] },
            ]}
          />
        );
      })}
    </>
  );
}

function CheckinCelebration({ visible, streak, xp, xpAwarded, tone, onDone }: { visible: boolean; streak: number; xp: number; xpAwarded: boolean; tone: 'gentle' | 'direct'; onDone: () => void }) {
  const backdrop = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0)).current;
  const checkRing = useRef(new Animated.Value(0)).current;
  const streakScale = useRef(new Animated.Value(0.6)).current;
  const captionOpacity = useRef(new Animated.Value(0)).current;
  const isMilestone = streak > 0 && streak % 7 === 0;

  useEffect(() => {
    if (!visible) return;
    backdrop.setValue(0); checkScale.setValue(0); checkRing.setValue(0);
    streakScale.setValue(0.6); captionOpacity.setValue(0);

    haptics.success();
    Animated.timing(backdrop, { toValue: 1, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    Animated.sequence([
      Animated.spring(checkScale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }),
    ]).start();
    Animated.timing(checkRing, { toValue: 1, duration: 500, delay: 80, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    Animated.sequence([
      Animated.delay(260),
      Animated.spring(streakScale, { toValue: 1, friction: 4.5, tension: 90, useNativeDriver: true }),
    ]).start(() => {
      if (isMilestone) { haptics.success(); setTimeout(() => haptics.success(), 180); }
    });
    Animated.sequence([
      Animated.delay(420),
      Animated.timing(captionOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [visible]);

  if (!visible) return null;
  return (
    <Modal transparent visible animationType="none">
      <Animated.View style={[styles.overlay, { opacity: backdrop }]}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: 140, height: 140, alignItems: 'center', justifyContent: 'center' }}>
            <CelebrationBurst count={isMilestone ? 34 : 20} />
            <Animated.View
              style={[
                styles.checkRing,
                { opacity: checkRing.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.5, 0] }), transform: [{ scale: checkRing.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.6] }) }] },
              ]}
            />
            <Animated.View style={[styles.checkBadge, { transform: [{ scale: checkScale }] }]}>
              <Icon name="check" size={40} color="#fff" strokeWidth={3} />
            </Animated.View>
          </View>

          <Text style={styles.title}>Check-in done</Text>

          <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, transform: [{ scale: streakScale }] }}>
            <AnimatedFlame size={26} color={colors.rose} />
            <Text style={styles.streakNumber}>{streak}</Text>
            <Text style={styles.streakLabel}>day{streak === 1 ? '' : 's'}</Text>
          </Animated.View>

          <Animated.View style={{ opacity: captionOpacity, alignItems: 'center', marginTop: 18 }}>
            {xpAwarded && <Text style={styles.xpText}>+{xp} XP</Text>}
            <Text style={styles.caption}>
              {isMilestone
                ? toneText(tone, { gentle: `A full week, banked. That's real momentum.`, direct: `${streak} days straight. That's not luck, that's discipline.` })
                : toneText(tone, { gentle: 'Another day banked — small and steady.', direct: "That's one more day you didn't skip." })}
            </Text>
            <Button title="Nice!" fullWidth={false} onPress={onDone} style={{ marginTop: 20, alignSelf: 'center' }} />
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}

export default function Checkin() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);

  const [mood, setMood] = useState(5);
  const [goal, setGoal] = useState('');
  const [reflection, setReflection] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [newStreak, setNewStreak] = useState(0);
  const [xpAwarded, setXpAwarded] = useState(true);

  async function submit() {
    setError('');
    if (!goal) return setError('Pick one goal for today.');
    if (!reflection.trim()) return setError('Add a one-sentence reflection.');
    setBusy(true);
    const res = await saveCheckin(mood, goal, reflection.trim());
    if (!res.ok) {
      setBusy(false);
      // A save that fails specifically because we're offline gets queued
      // instead of shown as an error — lib/offlineQueue.ts replays it (via
      // this exact saveCheckin call) once connectivity returns. No
      // celebration overlay here: the real new streak number depends on
      // server state this device doesn't have yet, and showing a fake "0"
      // would be actively misleading rather than just less exciting.
      if (isOffline()) {
        await enqueueCheckin(mood, goal, reflection.trim());
        show("Saved — will sync once you're back online", 'success');
        router.back();
        return;
      }
      return setError(res.error);
    }
    const streak = await getCurrentStreak();
    setBusy(false);
    setNewStreak(streak);
    setXpAwarded(res.data.xpAwarded);
    setCelebrating(true);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. */}
      <Feedback />
      <CheckinCelebration
        visible={celebrating}
        streak={newStreak}
        xp={XP.checkin}
        xpAwarded={xpAwarded}
        tone={toneState.tone}
        onDone={() => router.replace('/tabs')}
      />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap} keyboardDismissMode="on-drag">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">60-second check-in</Text>
      </View>
      <Text variant="muted" style={{ marginBottom: 20 }}>A quick pulse on your day.</Text>

      {/* Mood slider */}
      <Card>
        <Text variant="label">How's your mood right now?</Text>
        <Text style={{ fontSize: 32, fontWeight: '800', color: palette.accent, textAlign: 'center', marginVertical: 8 }}>
          {mood}<Text style={{ fontSize: 16, color: palette.textMuted }}> / 10</Text>
        </Text>
        <Slider
          minimumValue={1}
          maximumValue={10}
          step={1}
          value={mood}
          onValueChange={setMood}
          minimumTrackTintColor={palette.accent}
          maximumTrackTintColor={palette.border}
          thumbTintColor={palette.accent}
        />
      </Card>

      {/* Goal picker */}
      <Card>
        <Text variant="label" style={{ marginBottom: 10 }}>One goal for today</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {GOALS.map((g) => (
            <GoalPill key={g} label={g} active={goal === g} onPress={() => setGoal(g)} />
          ))}
        </View>
      </Card>

      {/* Reflection */}
      <Card>
        <Text variant="label" style={{ marginBottom: 8 }}>One sentence</Text>
        <Input
          placeholder="Today I feel..."
          value={reflection}
          onChangeText={setReflection}
          multiline
          maxLength={300}
          style={{ height: 70, textAlignVertical: 'top' }}
        />
      </Card>

      <ErrorText>{error}</ErrorText>
      <Button title="Save check-in" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      </ScrollView>
    </ScreenEnter>
  );
}

// GoalPill — extracted out of the GOALS.map() above so each pill gets its
// own usePressScale() instance (a single shared scale value would animate
// every pill together on any one tap).
function GoalPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: active }}
    >
      <Animated.View
        style={{
          paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999,
          borderWidth: 1.5,
          borderColor: active ? palette.accent : palette.border,
          backgroundColor: active ? palette.accent : 'transparent',
          transform: [{ scale }],
        }}
      >
        <Text style={{ color: active ? palette.accentInk : palette.text, fontWeight: '600', fontSize: 13 }}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  overlay: { flex: 1, backgroundColor: 'rgba(20,10,15,0.94)', alignItems: 'center', justifyContent: 'center' },
  particle: { position: 'absolute', top: '50%', left: '50%', marginTop: -6, marginLeft: -6 },
  checkRing: { position: 'absolute', width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: colors.good },
  checkBadge: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.good, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: typography.serifSemiBold, fontSize: 22, color: '#fff', marginTop: 18, textAlign: 'center' },
  streakNumber: { fontFamily: typography.serifSemiBold, fontSize: 30, color: '#fff' },
  streakLabel: { fontSize: 14, color: 'rgba(255,255,255,.7)' },
  xpText: { fontFamily: typography.mono, fontSize: 13, letterSpacing: 1, color: colors.pink, fontWeight: '700' },
  caption: { color: 'rgba(255,255,255,.8)', fontSize: 14, marginTop: 8, textAlign: 'center', lineHeight: 20, maxWidth: 280 },
});
