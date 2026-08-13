// ============================================================================
// app/tabs/mind.tsx — Mind (ORIGINAL.html #s-mind: "Emotional wellbeing &
// psychological health"). One scrollable screen: mood picker, breathing,
// grounding, affirmations, calming sounds, wins jar, letter to future me,
// weekly reflection, private journal. Consolidates what used to be separate
// checkin/mood/breathing/wins/letter/quotes/audio screens, matching
// ORIGINAL.html's single-screen layout. Existing Supabase-backed actions
// (lib/actions.ts, lib/api.ts) are reused as-is.
// ============================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Animated, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Audio } from 'expo-av';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, Input, usePressScale } from '../../lib/ui';
import { Icon, IconName } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { useConfirm } from '../../lib/useConfirm';
import { ensureAiConsent } from '../../lib/aiConsent';
import { logMood, completeBreathing, completeGrounding, addWin, listWins, listJournal, XP } from '../../lib/actions';
import { apiGet } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { useLocalState } from '../../lib/localStore';
import { MIND_KEY, DEFAULT_MIND, PREMIUM_KEY, DEFAULT_PREMIUM } from '../../lib/trackers';
import { getInventory } from '../../lib/pet';
import { pickRelevantWin } from '../../lib/pastWins';
import { mostDueDistortion, markDistortionReviewed, DistortionRecord } from '../../lib/distortionHistory';
import { ScreenEnter } from '../../lib/ScreenEnter';

// Exported so app/onboarding.tsx's day-1 mood chip (Tier 2.x "payoff moment")
// can reuse the exact same options instead of a second, driftable copy.
export const MOODS: { icon: IconName; label: string }[] = [
  { icon: 'mood-low', label: 'low' },
  { icon: 'mood-meh', label: 'meh' },
  { icon: 'mood-good', label: 'good' },
  { icon: 'mood-great', label: 'great' },
  { icon: 'starface', label: 'amazing' },
];
export const MOOD_SCORES = [2, 4, 7, 9, 10];
const MOOD_CUSTOM_COLORS = ['#8B6A78', '#C98BA5', '#FF9EC1', '#FF5C93', '#E0407A']; // ORIGINAL.html .mood-custom

// Exact ORIGINAL.html affirms/affirmsBonus (bonus unlocked by the Motivation
// Pack Petals reward).
const AFFIRMS = [
  'You have handled every hard day so far. Today is no different.',
  'Progress, not perfection.',
  'You are allowed to take up space and rest.',
  'One small step still moves you forward.',
  'Your feelings are valid, and they will pass.',
];
const AFFIRMS_BONUS = [
  'You are not behind. You are exactly where your story needs you to be.',
  'Rest is productive. Your nervous system is doing important work.',
  'You don\'t need to earn your worth today — you already have it.',
  'Small, boring consistency beats big, occasional effort.',
  'The version of you a year from now is being built by today\'s small choices.',
];

// Real, verified-reachable royalty-free loops (Mixkit Sound Effects Free
// License — https://mixkit.co/license/#sfxFree). The old Pixabay URLs here
// were placeholders that 403'd on every request.
// Ocean Waves + White Noise are Premium-gated, matching ORIGINAL.html gating
// some tracks behind its Premium toggle.
const TRACKS = [
  { key: 'rain', label: 'Gentle Rain', uri: 'https://assets.mixkit.co/active_storage/sfx/2393/2393-preview.mp3', premium: false },
  { key: 'forest', label: 'Forest', uri: 'https://assets.mixkit.co/active_storage/sfx/17/17-preview.mp3', premium: false },
  { key: 'waves', label: 'Ocean Waves', uri: 'https://assets.mixkit.co/active_storage/sfx/1185/1185-preview.mp3', premium: true },
  { key: 'white', label: 'White Noise', uri: 'https://assets.mixkit.co/active_storage/sfx/1177/1177-preview.mp3', premium: true },
  { key: 'focus', label: 'Binaural Focus', uri: 'https://assets.mixkit.co/active_storage/sfx/2135/2135-preview.mp3', premium: false },
];

const GROUNDING_STEPS = [
  '5 things you can see',
  '4 things you can touch',
  '3 things you can hear',
  '2 things you can smell',
  '1 thing you can taste',
];

interface Win { id: string; text: string; created_at: string; }

export default function Mind() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();
  const breathingScale = usePressScale();
  const groundingScale = usePressScale();
  const journalCardScale = usePressScale();
  const conversationalJournalScale = usePressScale();
  const distortionCatcherScale = usePressScale();
  const relationshipLabScale = usePressScale();
  const valuesScale = usePressScale();
  const supportBannerScale = usePressScale();
  const [mindState, setMindState] = useLocalState(MIND_KEY, DEFAULT_MIND);
  const [customMoodIcons, setCustomMoodIcons] = useState(false);
  useFocusEffect(useCallback(() => {
    getInventory().then((inv) => setCustomMoodIcons((inv['mood_icons_custom'] ?? 0) > 0));
  }, []));

  // ---- worth revisiting (distortion patterns due for a re-read) -------------
  const [dueDistortion, setDueDistortion] = useState<DistortionRecord | null>(null);
  useFocusEffect(useCallback(() => {
    mostDueDistortion().then(setDueDistortion);
  }, []));
  async function reviewDistortion() {
    if (!dueDistortion) return;
    await markDistortionReviewed(dueDistortion.name);
    show('Nice — marked as reviewed', 'success');
    setDueDistortion(await mostDueDistortion());
  }

  // ---- mood -----------------------------------------------------------------
  // -1 = nothing picked yet — was defaulting to index 2 ("good"), which made
  // the screen look like a mood was already logged before any tap.
  const [selectedMood, setSelectedMood] = useState(-1);
  // A real logged win shown after a low/struggling mood pick — never a
  // fabricated affirmation, and simply absent if the user has no wins
  // logged yet (cold start).
  const [comfortWin, setComfortWin] = useState<string | null>(null);
  async function pickMood(i: number) {
    const res = await logMood(MOOD_SCORES[i]);
    if (!res.ok) return show(res.error, 'error');
    setSelectedMood(i);
    setMindState((prev) => ({ ...prev, lastMoodLabel: MOODS[i].label, lastMoodAt: Date.now(), moodCount: prev.moodCount + 1 }));
    show(res.data.xpAwarded ? `+${XP.mood} XP` : 'Mood logged', 'success');
    if (i <= 1) {
      const win = await pickRelevantWin('mind');
      setComfortWin(win?.text ?? null);
    } else {
      setComfortWin(null);
    }
  }

  // ---- breathing (4-7-8) -----------------------------------------------------
  const [breatheOpen, setBreatheOpen] = useState(false);
  const [phase, setPhase] = useState<'ready' | 'inhale' | 'hold' | 'exhale' | 'done'>('ready');
  const scale = useRef(new Animated.Value(0.5)).current;
  const runningRef = useRef(false);

  function animateTo(v: number, ms: number): Promise<void> {
    // L19: without isInteraction:false, this counts as an "interaction" for
    // React Native's InteractionManager, which can make a navigation
    // gesture started mid-breath feel like it's fighting the animation.
    return new Promise((resolve) => Animated.timing(scale, { toValue: v, duration: ms, useNativeDriver: true, isInteraction: false }).start(() => resolve()));
  }
  async function runBreathCycle(n: number) {
    if (!runningRef.current || n >= 3) {
      if (runningRef.current) {
        runningRef.current = false;
        setPhase('done');
        const res = await completeBreathing();
        if (res.ok) show(res.data.xpAwarded ? `+${XP.breathing} XP` : 'Nice work', 'success');
      }
      return;
    }
    setPhase('inhale'); await animateTo(1, 4000);
    if (!runningRef.current) return;
    setPhase('hold'); await new Promise((r) => setTimeout(r, 7000));
    if (!runningRef.current) return;
    setPhase('exhale'); await animateTo(0.5, 8000);
    if (!runningRef.current) return;
    runBreathCycle(n + 1);
  }
  function startBreathing() {
    setBreatheOpen(true);
    runningRef.current = true;
    runBreathCycle(0);
  }
  function stopBreathing() {
    runningRef.current = false;
    setPhase('ready');
    scale.setValue(0.5);
  }
  useEffect(() => () => { runningRef.current = false; }, []);

  // ---- grounding (interactive 5-4-3-2-1 wizard) --------------------------------
  const [groundOpen, setGroundOpen] = useState(false);
  const [groundStep, setGroundStep] = useState(0);
  const [groundAnswers, setGroundAnswers] = useState<string[]>(['', '', '', '', '']);


  function startGrounding() {
    setGroundStep(0);
    setGroundAnswers(['', '', '', '', '']);
    setGroundOpen(true);
  }
  function setGroundAnswer(text: string) {
    setGroundAnswers((prev) => prev.map((a, i) => (i === groundStep ? text : a)));
  }
  async function groundNext() {
    if (!groundAnswers[groundStep].trim()) return show('Write something first.', 'error');
    if (groundStep < GROUNDING_STEPS.length - 1) {
      setGroundStep((s) => s + 1);
      return;
    }
    setGroundOpen(false);
    const res = await completeGrounding(groundAnswers);
    if (!res.ok) return show(res.error, 'error');
    show(res.data.xpAwarded ? `+${XP.grounding} XP` : 'Nice work', 'success');
  }

  // ---- affirmation ------------------------------------------------------------
  // Shared with the Quotes screen's "set as today's affirmation" via
  // mindState.todaysAffirmation, persisted through the same MIND_KEY state.
  const [hasMotivationPack, setHasMotivationPack] = useState(false);
  useFocusEffect(useCallback(() => {
    getInventory().then((inv) => setHasMotivationPack((inv['motivation_pack'] ?? 0) > 0));
  }, []));
  const affirmation = mindState.todaysAffirmation ?? { text: AFFIRMS[0], author: '' };
  function newAffirmation() {
    const pool = hasMotivationPack ? [...AFFIRMS, ...AFFIRMS_BONUS] : AFFIRMS;
    const text = pool[Math.floor(Math.random() * pool.length)];
    setMindState((prev) => ({ ...prev, todaysAffirmation: { text, author: '' } }));
  }

  // ---- calming sounds --------------------------------------------------------
  const [premium] = useLocalState(PREMIUM_KEY, DEFAULT_PREMIUM);
  // Payments are on hold — every premium feature is free for now. Plan
  // tracking stays intact (PREMIUM_KEY/premium.plan) so this can flip back
  // to `premium.plan !== 'free'` the moment payments are re-enabled.
  const isPremium = true;
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  useEffect(() => () => { if (sound) sound.unloadAsync(); }, [sound]);
  async function toggleTrack(t: typeof TRACKS[number]) {
    if (t.premium && !isPremium) {
      show('That track is Premium — tap Go Premium on your profile', 'info');
      return;
    }
    // Stop path: reset the UI state FIRST, native cleanup best-effort after.
    // Previously this awaited stopAsync()/unloadAsync() before touching
    // state — if either ever threw (a flaky native audio backend is exactly
    // the kind of thing that can), the catch below fired its "Could not
    // load that track" message (wrong for a stop) and playingKey/sound
    // never cleared. The pill still read as "active," so tapping it again
    // just re-entered this same branch and threw again — a track that
    // could start but had no way to ever be turned off from the UI. The
    // user's intent to stop should never stay hostage to a native call
    // succeeding.
    if (playingKey === t.key && sound) {
      const toStop = sound;
      setSound(null); setPlayingKey(null);
      try { await toStop.stopAsync(); await toStop.unloadAsync(); } catch { /* best-effort; UI already reflects stopped */ }
      return;
    }
    try {
      if (sound) {
        // Same reasoning as above: a failure unloading the PREVIOUS track
        // shouldn't block starting the new one, or silently leave `sound`
        // pointing at a track that's no longer really playing.
        try { await sound.unloadAsync(); } catch { /* best-effort */ }
        setSound(null); setPlayingKey(null);
      }
      // staysActiveInBackground: true — this screen's own copy ("plays even
      // while you browse other tabs") promised this; it was previously set
      // to false here, silently stopping playback on backgrounding contrary
      // to what was on screen. app/audio.tsx already uses true for these
      // same tracks, and UIBackgroundModes already declares 'audio' in
      // Info.plist, so the native capability was already there — this was
      // just the one JS flag not matching it.
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: true });
      const { sound: s } = await Audio.Sound.createAsync({ uri: t.uri }, { shouldPlay: true, isLooping: true, volume: 0.7 });
      setSound(s); setPlayingKey(t.key);
    } catch {
      show('Could not load that track', 'error');
    }
  }

  // ---- wins jar --------------------------------------------------------------
  const [winText, setWinText] = useState('');
  const [wins, setWins] = useState<Win[]>([]);
  const [submittingWin, setSubmittingWin] = useState(false);
  const loadWins = useCallback(async () => { const r = await listWins(); if (r.ok) setWins(r.data); }, []);
  // No guard here used to mean a rapid double-tap on "Add" (winText only
  // clears once the awaited addWin() call resolves) could submit the same
  // win twice, each awarding XP again — a real double-XP papercut, not just
  // a cosmetic one.
  async function submitWin() {
    if (!winText.trim() || submittingWin) return;
    setSubmittingWin(true);
    const res = await addWin(winText.trim());
    setSubmittingWin(false);
    if (!res.ok) return show(res.error, 'error');
    setWinText('');
    show(res.data.xpAwarded ? `+${XP.win} XP` : 'Win added', 'success');
    loadWins();
  }

  // ---- weekly reflection --------------------------------------------------------
  const [reflection, setReflection] = useState<string | null>(null);
  const [reflectionBusy, setReflectionBusy] = useState(false);
  async function generateReflection() {
    // H2/0055: the weekly summary (mood, wins, streak, task reflections)
    // only goes to the AI model once consent is recorded server-side —
    // declining still gets a real, warm reflection, just the non-AI
    // templated one. The route checks its own record of the choice this
    // triggers (lib/aiConsent.ts).
    await ensureAiConsent(confirm);
    setReflectionBusy(true);
    const res = await apiGet<{ reflection: string }>(`/api/weekly-reflection?tzOffsetMin=${new Date().getTimezoneOffset()}`);
    setReflectionBusy(false);
    if (res?.reflection) setReflection(res.reflection);
    else show('Could not build your reflection right now.', 'error');
  }

  // ---- private journal --------------------------------------------------------
  // Journaling itself (with crisis detection + adaptive prompt) lives at
  // /journal — this screen only shows a lightweight entry count and
  // links out, rather than duplicating that safety-sensitive logic here.
  const [journalCount, setJournalCount] = useState<number | null>(null);
  const loadJournal = useCallback(async () => {
    const r = await listJournal();
    if (r.ok) setJournalCount(r.data.length);
  }, []);

  useFocusEffect(useCallback(() => { loadWins(); loadJournal(); }, [loadWins, loadJournal]));

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. This is the
          screen with Calming Sounds' "Could not load that track" error —
          that toast sits well below the fold, so this bug meant a real
          load failure there could fire with zero visible feedback, on top
          of the separate stuck-playback bug already fixed. Confirm is
          unaffected — it uses a real <Modal>. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap} keyboardDismissMode="on-drag">
      <Confirm />
      <View style={styles.header}>
        <View style={[styles.catLogo, { backgroundColor: colors.catMind }]}>
          <Icon name="mind" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text, flex: 1 }}>
          Emotional wellbeing &amp; psychological health
        </Text>
      </View>

      <Card>
        <Text style={{ fontSize: 16, fontWeight: '700', color: palette.text }}>How are you today?</Text>
        <Mini style={{ marginBottom: 6 }}>Tap what fits</Mini>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          {MOODS.map((m, i) => (
            <MoodPickerButton
              key={m.label}
              mood={m}
              selected={i === selectedMood}
              // Petals-shop "Custom Mood Icons" reward: each face gets its own
              // filled hue instead of one flat outline color, matching
              // ORIGINAL.html's .moods.mood-custom palette.
              customColor={MOOD_CUSTOM_COLORS[i]}
              customMoodIcons={customMoodIcons}
              onPress={() => pickMood(i)}
            />
          ))}
        </View>
      </Card>

      {comfortWin && (
        <Card variant="tint" style={{ borderColor: palette.accent }}>
          <Mini style={{ marginBottom: 4 }}>You've done hard things before</Mini>
          <Text style={{ color: palette.text, fontWeight: '600', lineHeight: 20 }}>"{comfortWin}"</Text>
        </Card>
      )}

      {/* Quest-based reframing: same two tools (completeBreathing/
          completeGrounding, unchanged XP amounts from lib/actions.ts), just
          labeled and laid out as short quests rather than bare buttons —
          a name, what it's for, and the reward up front, the way a game
          would present an optional side-quest. No new mechanic invented. */}
      <SectionLabel>Quests</SectionLabel>
      <View style={{ gap: 10 }}>
        <Pressable
          onPress={startBreathing}
          onPressIn={breathingScale.onPressIn}
          onPressOut={breathingScale.onPressOut}
          accessibilityRole="button"
          accessibilityLabel="Start 4-7-8 breathing exercise"
        >
          <Animated.View
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12,
              backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.border,
              borderRadius: 16, padding: 14,
              transform: [{ scale: breathingScale.scale }],
            }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="breathe" size={20} color={palette.accentInk} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 14.5, color: palette.text }}>Breathing Reset</Text>
              <Mini style={{ marginTop: 2 }}>A 1-minute guided breath to steady yourself</Mini>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="gem" size={13} color={palette.accent} />
              <Mini style={{ color: palette.accent, fontWeight: '700' }}>+{XP.breathing}</Mini>
            </View>
          </Animated.View>
        </Pressable>
        <Pressable
          onPress={startGrounding}
          onPressIn={groundingScale.onPressIn}
          onPressOut={groundingScale.onPressOut}
          accessibilityRole="button"
          accessibilityLabel="Start 5-4-3-2-1 grounding exercise"
        >
          <Animated.View
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12,
              backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.border,
              borderRadius: 16, padding: 14,
              transform: [{ scale: groundingScale.scale }],
            }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="globe" size={20} color={palette.accentInk} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 14.5, color: palette.text }}>5-4-3-2-1 Grounding</Text>
              <Mini style={{ marginTop: 2 }}>Notice five things around you to feel more present</Mini>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="gem" size={13} color={palette.accent} />
              <Mini style={{ color: palette.accent, fontWeight: '700' }}>+{XP.grounding}</Mini>
            </View>
          </Animated.View>
        </Pressable>
      </View>

      {breatheOpen && (
        <Card style={{ alignItems: 'center' }}>
          <Mini style={{ marginBottom: 10 }}>
            {phase === 'ready' ? 'Getting ready…' : phase === 'inhale' ? 'Breathe in…' : phase === 'hold' ? 'Hold…' : phase === 'exhale' ? 'Breathe out…' : 'Well done.'}
          </Mini>
          <View style={{ height: 140, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={{ width: 100, height: 100, borderRadius: 50, backgroundColor: palette.accent, opacity: 0.85, transform: [{ scale }] }} />
          </View>
          {phase === 'done' ? (
            <Button title="Close" size="sm" variant="ghost" onPress={() => { setBreatheOpen(false); setPhase('ready'); }} />
          ) : (
            <Button title="Stop" size="sm" variant="ghost" onPress={() => { stopBreathing(); setBreatheOpen(false); }} />
          )}
        </Card>
      )}

      {groundOpen && (
        <Card>
          <Mini style={{ marginBottom: 4 }}>5-4-3-2-1 grounding · step {groundStep + 1} of {GROUNDING_STEPS.length}</Mini>
          <Text style={{ fontFamily: typography.serifMedium, fontSize: 18, color: palette.text, marginTop: 8, marginBottom: 10 }}>
            {GROUNDING_STEPS[groundStep]}
          </Text>
          <Input
            placeholder="Write what comes to mind…"
            value={groundAnswers[groundStep]}
            onChangeText={setGroundAnswer}
            multiline
            style={{ height: 70, textAlignVertical: 'top' }}
          />
          <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 12, marginBottom: 12 }}>
            {GROUNDING_STEPS.map((_, i) => (
              <View
                key={i}
                style={{
                  width: i === groundStep ? 18 : 6, height: 6, borderRadius: 3,
                  backgroundColor: i === groundStep ? palette.accent : palette.border,
                }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Close" variant="ghost" size="sm" fullWidth={false} onPress={() => setGroundOpen(false)} style={{ flex: 1 }} />
            <Button
              title={groundStep < GROUNDING_STEPS.length - 1 ? 'Next' : 'Finish'}
              size="sm"
              fullWidth={false}
              onPress={groundNext}
              disabled={!groundAnswers[groundStep].trim()}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      )}

      <Card variant="tint" style={{ alignItems: 'center', marginTop: 14 }}>
        <Mini>Today's affirmation</Mini>
        <Text style={{ fontFamily: typography.serif, fontStyle: 'italic', fontSize: 18, lineHeight: 25, textAlign: 'center', marginTop: 6, color: palette.text }}>
          "{affirmation.text}"
        </Text>
        {!!affirmation.author && <Mini style={{ marginTop: 6 }}>— {affirmation.author}</Mini>}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, width: '100%' }}>
          <Button title="New affirmation" variant="ghost" size="sm" fullWidth={false} onPress={newAffirmation} style={{ flex: 1 }} />
          <Button title="Browse quotes" variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/quotes')} style={{ flex: 1 }} />
        </View>
      </Card>

      <SectionLabel>Calming sounds</SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {TRACKS.map((t) => (
            <SoundTrackChip
              key={t.key}
              track={t}
              active={playingKey === t.key}
              locked={!!t.premium && !isPremium}
              onPress={() => toggleTrack(t)}
            />
          ))}
        </View>
        {/* paddingRight clears the persistent crisis-access button, which
            sits fixed at the screen's bottom-right on every screen and
            would otherwise clip this line's last word */}
        <Mini style={{ paddingRight: 50 }}>Gentle looping ambience — plays even while you browse other tabs.</Mini>
      </Card>

      <SectionLabel>Wins jar</SectionLabel>
      <Card>
        <Mini style={{ marginBottom: 10 }}>Drop in a small win — anything you're proud of.</Mini>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Input placeholder="e.g. Went for a walk today" value={winText} onChangeText={setWinText} maxLength={120} style={{ flex: 1 }} />
          <Button title="Add" size="sm" fullWidth={false} onPress={submitWin} loading={submittingWin} />
        </View>
        {wins.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {wins.slice(0, 8).map((w) => (
              <View key={w.id} style={{ backgroundColor: palette.surfaceAlt, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}>
                <Text style={{ fontSize: 12, color: palette.accent, fontWeight: '600' }}>✓ {w.text}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <SectionLabel>Letter to future me</SectionLabel>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Write to yourself</Text>
          <Mini>Sealed for 30 days, with room for photos</Mini>
        </View>
        <Button title="Open" variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/letter')} />
      </Card>

      <SectionLabel>Weekly reflection</SectionLabel>
      <Card variant="tint">
        <Mini style={{ lineHeight: 18 }}>
          {reflection ?? "Tap below for a short, personal reflection on your week, written just for you."}
        </Mini>
        <Button title="Reflect on my week" variant="ghost" size="sm" onPress={generateReflection} loading={reflectionBusy} style={{ marginTop: 12 }} />
      </Card>

      <SectionLabel>Private journal</SectionLabel>
      <Pressable
        onPress={() => router.push('/journal')}
        onPressIn={journalCardScale.onPressIn}
        onPressOut={journalCardScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Open your journal"
      >
        <Animated.View style={{ transform: [{ scale: journalCardScale.scale }] }}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="book" size={22} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Open your journal</Text>
              <Mini>{journalCount != null ? `${journalCount} entr${journalCount === 1 ? 'y' : 'ies'} · ` : ''}Private to you, with a daily prompt</Mini>
            </View>
            <Icon name="trend" size={16} color={palette.textMuted} />
          </Card>
        </Animated.View>
      </Pressable>

      <Pressable
        onPress={() => router.push('/conversational-journal')}
        onPressIn={conversationalJournalScale.onPressIn}
        onPressOut={conversationalJournalScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Conversational journaling"
        style={{ marginTop: 10 }}
      >
        <Animated.View style={{ transform: [{ scale: conversationalJournalScale.scale }] }}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="chat" size={22} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Conversational journaling</Text>
              <Mini>A real back-and-forth instead of a single prompt</Mini>
            </View>
            <Icon name="trend" size={16} color={palette.textMuted} />
          </Card>
        </Animated.View>
      </Pressable>

      <SectionLabel>CBT tools</SectionLabel>
      <Pressable
        onPress={() => router.push('/distortion-catcher')}
        onPressIn={distortionCatcherScale.onPressIn}
        onPressOut={distortionCatcherScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Cognitive Distortion Catcher"
      >
        <Animated.View style={{ transform: [{ scale: distortionCatcherScale.scale }] }}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="mind" size={22} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Cognitive Distortion Catcher</Text>
              <Mini>Write a worry, spot the pattern, get a gentle reframe</Mini>
            </View>
            <Icon name="trend" size={16} color={palette.textMuted} />
          </Card>
        </Animated.View>
      </Pressable>

      {dueDistortion && (
        <Card variant="tint" style={{ marginTop: 10 }}>
          <Mini>Worth revisiting</Mini>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 15, color: palette.accent, marginTop: 4 }}>
            {dueDistortion.name}
          </Text>
          <Text style={{ fontSize: 13, color: palette.text, lineHeight: 19, marginTop: 6 }} numberOfLines={3}>
            {dueDistortion.reframe}
          </Text>
          <Mini style={{ marginTop: 6 }}>This pattern has come up {dueDistortion.timesSeen}x — worth a re-read.</Mini>
          <Button title="Reviewed" variant="ghost" size="sm" fullWidth={false} onPress={reviewDistortion} style={{ marginTop: 10 }} />
        </Card>
      )}

      <Pressable
        onPress={() => router.push('/relationship-lab')}
        onPressIn={relationshipLabScale.onPressIn}
        onPressOut={relationshipLabScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Relationship Lab"
        style={{ marginTop: 10 }}
      >
        <Animated.View style={{ transform: [{ scale: relationshipLabScale.scale }] }}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="community" size={22} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Relationship Lab</Text>
              <Mini>Practice a hard conversation before having it for real</Mini>
            </View>
            <Icon name="trend" size={16} color={palette.textMuted} />
          </Card>
        </Animated.View>
      </Pressable>

      <Pressable
        onPress={() => router.push('/values')}
        onPressIn={valuesScale.onPressIn}
        onPressOut={valuesScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="My Values and Why"
        style={{ marginTop: 10 }}
      >
        <Animated.View style={{ transform: [{ scale: valuesScale.scale }] }}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="gem" size={22} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>My Values & Why</Text>
              <Mini>What matters to you, and why — we'll bring it back when things get hard</Mini>
            </View>
            <Icon name="trend" size={16} color={palette.textMuted} />
          </Card>
        </Animated.View>
      </Pressable>

      <Pressable
        onPress={() => router.push('/support')}
        onPressIn={supportBannerScale.onPressIn}
        onPressOut={supportBannerScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Feeling overwhelmed? You're not alone — tap for helplines and trusted adults."
      >
        <Animated.View
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.surfaceAlt,
            borderWidth: 1, borderColor: palette.border, borderRadius: 16, padding: 14, marginTop: 14,
            transform: [{ scale: supportBannerScale.scale }],
          }}
        >
          <Icon name="lifering" size={22} color={palette.danger} strokeWidth={1.7} />
          <Text style={{ flex: 1, fontSize: 12.5, color: palette.danger, fontWeight: '600', lineHeight: 18 }}>
            Feeling overwhelmed? You're not alone — tap for helplines and trusted adults.
          </Text>
        </Animated.View>
      </Pressable>
      </ScrollView>
    </ScreenEnter>
  );
}

// MoodPickerButton / SoundTrackChip — extracted out of their respective
// .map() calls above so each button/chip gets its own usePressScale()
// instance (a single shared scale value would animate every option in the
// list together on any one tap).
function MoodPickerButton({
  mood,
  selected,
  customColor,
  customMoodIcons,
  onPress,
}: {
  mood: (typeof MOODS)[number];
  selected: boolean;
  customColor: string;
  customMoodIcons: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  const iconColor = selected ? palette.accentInk : customMoodIcons ? customColor : palette.textMuted;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="radio"
      accessibilityLabel={mood.label}
      accessibilityState={{ checked: selected }}
    >
      <Animated.View
        style={{
          width: 52, height: 52, borderRadius: 26,
          backgroundColor: selected ? palette.accent : palette.surface,
          borderWidth: 1.5, borderColor: selected ? palette.accent : palette.border,
          alignItems: 'center', justifyContent: 'center',
          transform: [{ scale }],
        }}
      >
        <Icon name={mood.icon} size={24} color={iconColor} strokeWidth={1.7} filled={customMoodIcons && !selected} />
      </Animated.View>
    </Pressable>
  );
}

function SoundTrackChip({
  track,
  active,
  locked,
  onPress,
}: {
  track: (typeof TRACKS)[number];
  active: boolean;
  locked: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={locked ? `${track.label} (premium)` : active ? `Pause ${track.label}` : `Play ${track.label}`}
      accessibilityState={{ selected: active, disabled: locked }}
    >
      <Animated.View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 6,
          paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999,
          backgroundColor: active ? palette.accent : palette.surfaceAlt,
          opacity: locked ? 0.6 : 1,
          transform: [{ scale }],
        }}
      >
        <Icon name={locked ? 'lock' : active ? 'pause' : 'play'} size={13} color={active ? palette.accentInk : palette.accent} />
        <Text style={{ color: active ? palette.accentInk : palette.accent, fontWeight: '700', fontSize: 12 }}>{track.label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
