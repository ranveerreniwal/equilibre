// ============================================================================
// app/tabs/study.tsx — Study (ORIGINAL.html #s-study: "Academics").
// ----------------------------------------------------------------------------
// Study pet, focus timer, Deep Focus Lock, subject picker, photo-verified
// goals. No Anthropic key yet, so "photo verification" is a real, honest
// non-AI fallback: marking a goal done launches the camera/library so a real
// photo gets attached and stored locally, but nothing reviews it — the
// success message says plainly that it's on the honor system, not AI-checked.
// ============================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Image, Pressable, Modal, Alert, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, Pill, CheckItem } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { useLocalState } from '../../lib/localStore';
import { useProfile } from '../../lib/useProfile';
import { STUDY_KEY, DEFAULT_STUDY, StudyGoal, Flashcard } from '../../lib/trackers';
import { PET_SPECIES, PetSpecies } from '../../lib/PetAvatar';
import { AnimatedPet, AnimatedPetHandle, PetAnim } from '../../lib/AnimatedPet';
import { PetMood } from '../../lib/pet';
import { levelForXp } from '../../lib/xp';
import { SpinWheel, SpinWheelHandle } from '../../lib/SpinWheel';

const TIMER_PRESETS = [25, 45, 60, 90];
const BREAK_PRESETS = [5, 10, 15];
const LOCK_PRESETS = [30, 60, 120];

// XP-tier energy (ORIGINAL.html): the Study pet's energy comes from total XP,
// not recent mood — a different axis than the Pet screen's companion, which
// still mirrors check-in mood.
type Energy = 'lazy' | 'sleepy' | 'content' | 'energetic' | 'hyper';
function energyForXp(xp: number): Energy {
  if (xp < 300) return 'lazy';
  if (xp < 1000) return 'sleepy';
  if (xp < 2500) return 'content';
  if (xp < 5000) return 'energetic';
  return 'hyper';
}
const ENERGY_LABEL: Record<Energy, string> = {
  lazy: 'very lazy 😴', sleepy: 'sleepy', content: 'content', energetic: 'energetic ⚡', hyper: 'EXTREMELY hyper ⚡⚡⚡',
};
// Reuse PetAvatar's 4 mouth shapes for the 5 energy tiers.
const ENERGY_MOOD: Record<Energy, PetMood> = {
  lazy: 'low', sleepy: 'low', content: 'content', energetic: 'happy', hyper: 'happy',
};
// ORIGINAL.html's petLazy/(none)/pet-happy/pet-hyper idle-animation mapping.
const ENERGY_ANIM: Record<Energy, PetAnim> = {
  lazy: 'lazy', sleepy: 'lazy', content: 'none', energetic: 'bob', hyper: 'hyper',
};

function fmtClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// Accepts "1h 30m", "1h30m", "90", "2:15" — matches ORIGINAL.html's
// parseCustomDuration. Returns whole minutes, or null if unparseable.
function parseCustomDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const colon = t.match(/^(\d{1,2}):(\d{2})$/);
  if (colon) return parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10);
  const hm = t.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?$/);
  if (hm && (hm[1] || hm[2])) return parseInt(hm[1] || '0', 10) * 60 + parseInt(hm[2] || '0', 10);
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return null;
}

export default function Study() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { profile } = useProfile();
  const [study, setStudy] = useLocalState(STUDY_KEY, DEFAULT_STUDY);
  const [pickerOpen, setPickerOpen] = useState(false);

  const species = (study.petSpecies ?? 'fox') as PetSpecies;
  const energy = energyForXp(profile?.xp ?? 0);
  const petName = study.petNames?.[species] ?? PET_SPECIES.find((s) => s.key === species)?.label ?? 'Buddy';
  const petRef = useRef<AnimatedPetHandle>(null);

  // ---- study method 1: Pomodoro timer (work/break auto-cycling) ----
  const [timerMins, setTimerMins] = useState(25);
  const [breakMins, setBreakMins] = useState(5);
  const [pomodoroPhase, setPomodoroPhase] = useState<'work' | 'break'>('work');
  const [cyclesCompleted, setCyclesCompleted] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (running) {
      tickRef.current = setInterval(() => {
        setSecondsLeft((s) => {
          if (s <= 1) {
            if (tickRef.current) clearInterval(tickRef.current);
            if (pomodoroPhase === 'work') {
              setStudy((prev) => ({ ...prev, focusMinutesToday: prev.focusMinutesToday + timerMins, focusSessionsCount: prev.focusSessionsCount + 1 }));
              setCyclesCompleted((c) => c + 1);
              setPomodoroPhase('break');
              show('Work session done — break time', 'success');
              return breakMins * 60;
            }
            setPomodoroPhase('work');
            show('Break over — back to focus', 'success');
            return timerMins * 60;
          }
          return s - 1;
        });
      }, 1000);
    }
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
  }, [running, pomodoroPhase, timerMins, breakMins]);

  function pickTimer(mins: number) {
    setTimerMins(mins);
    setPomodoroPhase('work');
    setSecondsLeft(mins * 60);
    setRunning(false);
  }
  function pickBreak(mins: number) {
    setBreakMins(mins);
    if (pomodoroPhase === 'break') setSecondsLeft(mins * 60);
  }
  function toggleTimer() { setRunning((r) => !r); }
  function resetTimer() {
    setRunning(false);
    setPomodoroPhase('work');
    setCyclesCompleted(0);
    setSecondsLeft(timerMins * 60);
  }
  function pickCustomTimer() {
    Alert.prompt?.('Custom work length', 'e.g. "1h 30m", "90", or "2:15"', (text) => {
      const mins = parseCustomDuration(text ?? '');
      if (!mins || mins <= 0) return show('Could not read that duration', 'error');
      pickTimer(mins);
    });
  }
  function pickCustomBreak() {
    Alert.prompt?.('Custom break length', 'e.g. "10", or "2:15"', (text) => {
      const mins = parseCustomDuration(text ?? '');
      if (!mins || mins <= 0) return show('Could not read that duration', 'error');
      pickBreak(mins);
    });
  }

  // ---- deep focus lock ----
  const [lockMins, setLockMins] = useState(30);
  function pickCustomLock() {
    Alert.prompt?.('Custom lock length', 'e.g. "1h 30m", "90", or "2:15"', (text) => {
      const mins = parseCustomDuration(text ?? '');
      if (!mins || mins <= 0) return show('Could not read that duration', 'error');
      setLockMins(mins);
    });
  }
  const [lockOpen, setLockOpen] = useState(false);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(30 * 60);
  const lockTickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (lockOpen) {
      lockTickRef.current = setInterval(() => {
        setLockSecondsLeft((s) => {
          if (s <= 1) {
            if (lockTickRef.current) clearInterval(lockTickRef.current);
            setLockOpen(false);
            setStudy((prev) => ({ ...prev, focusSessionsCount: prev.focusSessionsCount + 1 }));
            show('Deep Focus complete', 'success');
            return 0;
          }
          return s - 1;
        });
      }, 1000);
    }
    return () => { if (lockTickRef.current) clearInterval(lockTickRef.current); };
  }, [lockOpen]);

  function startDeepFocus() {
    setLockSecondsLeft(lockMins * 60);
    setConfirmingEarly(false);
    setLockOpen(true);
  }
  const [confirmingEarly, setConfirmingEarly] = useState(false);
  const [finishingEarly, setFinishingEarly] = useState(false);
  const lockPetRef = useRef<AnimatedPetHandle>(null);
  function requestFinishEarly() {
    setConfirmingEarly(true);
  }
  function cancelFinishEarly() {
    setConfirmingEarly(false);
  }
  function finishEarly() {
    // Non-AI fallback: no photo verification pipeline configured yet, so we
    // trust the tap and unlock immediately rather than blocking on a feature
    // that doesn't exist.
    if (finishingEarly) return;
    setFinishingEarly(true);
    // The disappointed reaction plays as the actual consequence of
    // confirming, not just of opening the dialog — so the modal stays open
    // for the animation's ~750ms before closing.
    lockPetRef.current?.react();
    setTimeout(() => {
      setFinishingEarly(false);
      setConfirmingEarly(false);
      setLockOpen(false);
      show('Unlocked — nice work', 'success');
    }, 750);
  }

  // ---- subject wheel: real SVG pie wheel, see lib/SpinWheel.tsx ----
  const [spinning, setSpinning] = useState(false);
  const [wheelResult, setWheelResult] = useState<string | null>(null);
  const wheelRef = useRef<SpinWheelHandle>(null);

  function spinWheel() {
    setWheelResult(null);
    wheelRef.current?.spin();
  }

  function editSubjects() {
    Alert.prompt?.(
      'Edit study wheel',
      'Subjects separated by commas (up to 8).',
      (text) => {
        if (!text?.trim()) return;
        let list = text.split(',').map((s) => s.trim()).filter((s) => s.length);
        if (list.length < 1) return show('Add at least one subject', 'error');
        if (list.length > 8) list = list.slice(0, 8);
        setStudy((prev) => ({ ...prev, wheelSubjects: list }));
        setWheelResult(null);
        show('Study wheel updated', 'success');
      },
      'plain-text',
      study.wheelSubjects.join(', '),
    );
  }

  // ---- study method 2: active-recall flashcards ----
  const [cardIdx, setCardIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const safeCardIdx = study.flashcards.length ? Math.min(cardIdx, study.flashcards.length - 1) : 0;
  const currentCard: Flashcard | undefined = study.flashcards[safeCardIdx];

  function stepCard(dir: 1 | -1) {
    setCardFlipped(false);
    setCardIdx((i) => {
      const n = study.flashcards.length;
      if (n === 0) return 0;
      return (i + dir + n) % n;
    });
  }
  function markCard(known: boolean) {
    if (known) setStudy((prev) => ({ ...prev, flashcardsKnownCount: prev.flashcardsKnownCount + 1 }));
    stepCard(1);
  }
  function addFlashcard() {
    Alert.prompt?.('Add a flashcard', 'Front — the question or term', (front) => {
      if (!front?.trim()) return;
      Alert.prompt?.('Add a flashcard', 'Back — the answer', (back) => {
        if (!back?.trim()) return;
        const card: Flashcard = { id: `fc-${Date.now()}`, front: front.trim(), back: back.trim() };
        setStudy((prev) => ({ ...prev, flashcards: [...prev.flashcards, card] }));
      });
    });
  }
  function deleteFlashcard() {
    if (!currentCard) return;
    setStudy((prev) => ({ ...prev, flashcards: prev.flashcards.filter((c) => c.id !== currentCard.id) }));
    setCardFlipped(false);
    setCardIdx(0);
  }

  // ---- study goals ----
  // Marking a goal done is a real photo capture/attach — but nothing reviews
  // the photo (no AI key configured), so we say so plainly rather than
  // pretending it was verified.
  function toggleGoal(id: string) {
    const goal = study.goals.find((g) => g.id === id);
    if (!goal) return;
    if (goal.done) {
      setStudy((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === id ? { ...g, done: false, photoUri: undefined } : g)),
      }));
      return;
    }
    Alert.alert(
      'Verify with a photo',
      'Attach a quick photo as your own proof. This isn\'t AI-checked — it\'s just for you, on the honor system.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Take photo', onPress: () => attachPhoto(id, 'camera') },
        { text: 'Choose from library', onPress: () => attachPhoto(id, 'library') },
        { text: 'Mark done without a photo', onPress: () => completeGoal(id, undefined) },
      ],
    );
  }

  async function attachPhoto(id: string, source: 'camera' | 'library') {
    try {
      const perm = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return show('Permission needed to attach a photo.', 'error');
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 0.5 })
        : await ImagePicker.launchImageLibraryAsync({ quality: 0.5 });
      if (result.canceled) return;
      completeGoal(id, result.assets[0].uri);
    } catch {
      show('Could not attach a photo', 'error');
    }
  }

  function completeGoal(id: string, photoUri: string | undefined) {
    setStudy((prev) => ({ ...prev, goals: prev.goals.map((g) => (g.id === id ? { ...g, done: true, photoUri } : g)) }));
    show(photoUri ? 'Photo attached — not AI-verified, just for you' : 'Marked done', 'success');
  }
  function deleteGoal(id: string) {
    setStudy((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
  }
  const GOAL_LIMIT = 12;
  function addGoal() {
    if (study.goals.length >= GOAL_LIMIT) {
      return show(`You've reached the ${GOAL_LIMIT}-goal limit — clear one out first`, 'error');
    }
    Alert.prompt?.('Add a study goal', undefined, (text) => {
      if (!text?.trim()) return;
      const goalText = text.trim();
      Alert.prompt?.(
        'Time limit? (optional)',
        'Days until due — e.g. "7". Leave blank for no deadline.',
        (daysText) => {
          const days = daysText?.trim() ? parseInt(daysText.trim(), 10) : NaN;
          const dueDate = Number.isFinite(days) && days > 0
            ? new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
            : undefined;
          const goal: StudyGoal = { id: `g-${Date.now()}`, text: goalText, done: false, dueDate };
          setStudy((prev) => ({ ...prev, goals: [...prev.goals, goal] }));
        },
        'plain-text',
        '',
        'number-pad',
      );
    });
  }
  function daysRemainingLabel(dueDate?: string): string | null {
    if (!dueDate) return null;
    const due = new Date(`${dueDate}T00:00:00`);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const diff = Math.round((due.getTime() - now.getTime()) / 86400000);
    if (diff < 0) return 'Overdue';
    if (diff === 0) return 'Due today';
    return `${diff} day${diff === 1 ? '' : 's'} left`;
  }
  function renamePet() {
    Alert.prompt?.('Name your pet', undefined, (text) => {
      if (!text?.trim()) return;
      setStudy((prev) => ({ ...prev, petNames: { ...prev.petNames, [species]: text.trim() } }));
    }, 'plain-text', petName);
  }
  function choosePet(next: PetSpecies) {
    setStudy((prev) => ({ ...prev, petSpecies: next }));
    setPickerOpen(false);
  }

  const petLevel = levelForXp(profile?.xp ?? 0);
  const overdueGoalCount = study.goals.filter((g) => !g.done && daysRemainingLabel(g.dueDate) === 'Overdue').length;

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={styles.header}>
        <View style={[styles.catLogo, { backgroundColor: colors.catStudy }]}>
          <Icon name="academics" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Academics</Text>
      </View>

      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Your study pet</Mini>
        <AnimatedPet ref={petRef} anim={ENERGY_ANIM[energy]} mood={ENERGY_MOOD[energy]} accessories={[]} species={species} size={110} />
        <Pressable onPress={renamePet} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: palette.text }}>{petName}</Text>
          <Icon name="pencil" size={14} color={palette.textMuted} />
        </Pressable>
        <Mini style={{ marginTop: 2 }}>Level {petLevel} · {ENERGY_LABEL[energy]} · fed by your XP</Mini>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Button title="Change pet" variant="ghost" size="sm" onPress={() => setPickerOpen((v) => !v)} style={{ width: 160 }} />
          {(energy === 'energetic' || energy === 'hyper') && (
            <Button title="Do a trick" variant="ghost" size="sm" onPress={() => petRef.current?.trick()} style={{ width: 130 }} />
          )}
        </View>
        {pickerOpen && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 14 }}>
            {PET_SPECIES.map((s) => (
              <Pressable
                key={s.key}
                onPress={() => choosePet(s.key)}
                style={{
                  alignItems: 'center', padding: 8, borderRadius: 14, width: 68,
                  backgroundColor: species === s.key ? colors.blush : 'transparent',
                  borderWidth: species === s.key ? 1.5 : 0, borderColor: colors.rose,
                }}
              >
                <Text style={{ fontSize: 26 }}>{s.glyph}</Text>
                <Mini style={{ marginTop: 2 }}>{s.label}</Mini>
              </Pressable>
            ))}
          </View>
        )}
      </Card>

      <Card>
        <Mini style={{ textAlign: 'center' }}>Study method 1 · Pomodoro timer</Mini>
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 56, color: pomodoroPhase === 'break' ? colors.good : palette.text }}>
            {fmtClock(secondsLeft)}
          </Text>
          <Mini style={{ marginTop: 2, textTransform: 'uppercase', letterSpacing: 1 }}>
            {pomodoroPhase === 'break'
              ? (running ? 'Break — relax' : 'Break paused')
              : (running ? 'Focusing…' : 'Pick a length below')}
            {cyclesCompleted > 0 ? ` · Round ${cyclesCompleted + 1}` : ''}
          </Mini>
        </View>
        <Mini style={{ marginBottom: 4 }}>Work length</Mini>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
          {TIMER_PRESETS.map((m) => (
            <Pill key={m} label={`${m} min`} active={timerMins === m} onPress={() => pickTimer(m)} />
          ))}
          <Pill label="Custom" active={!TIMER_PRESETS.includes(timerMins)} onPress={pickCustomTimer} />
        </View>
        <Mini style={{ marginTop: 10, marginBottom: 4 }}>Break length</Mini>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
          {BREAK_PRESETS.map((m) => (
            <Pill key={m} label={`${m} min`} active={breakMins === m} onPress={() => pickBreak(m)} />
          ))}
          <Pill label="Custom" active={!BREAK_PRESETS.includes(breakMins)} onPress={pickCustomBreak} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Button title={running ? 'Pause' : 'Start'} size="sm" onPress={toggleTimer} style={{ flex: 1 }} />
          <Button title="Reset" variant="ghost" size="sm" onPress={resetTimer} style={{ flex: 1 }} />
        </View>
      </Card>

      <Card>
        <Mini style={{ textAlign: 'center' }}>Study method 2 · Active recall flashcards</Mini>
        {currentCard ? (
          <>
            <Pressable
              onPress={() => setCardFlipped((f) => !f)}
              style={{
                minHeight: 130, alignItems: 'center', justifyContent: 'center',
                backgroundColor: colors.blush, borderRadius: 16, marginVertical: 10, padding: 16,
              }}
            >
              <Mini color={colors.mauve}>{cardFlipped ? 'Answer' : 'Question'} · {safeCardIdx + 1}/{study.flashcards.length}</Mini>
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 19, color: colors.ink, textAlign: 'center', marginTop: 8 }}>
                {cardFlipped ? currentCard.back : currentCard.front}
              </Text>
              <Mini color={colors.mauve} style={{ marginTop: 10 }}>Tap to flip</Mini>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="‹" variant="ghost" size="sm" onPress={() => stepCard(-1)} style={{ width: 44 }} />
              <Button title="Still learning" variant="ghost" size="sm" onPress={() => markCard(false)} style={{ flex: 1 }} />
              <Button title="Got it" size="sm" onPress={() => markCard(true)} style={{ flex: 1 }} />
              <Button title="›" variant="ghost" size="sm" onPress={() => stepCard(1)} style={{ width: 44 }} />
            </View>
          </>
        ) : (
          <Mini style={{ textAlign: 'center', marginVertical: 20 }}>No flashcards yet — add your first below.</Mini>
        )}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <Button title="+ Add flashcard" variant="ghost" size="sm" onPress={addFlashcard} style={{ flex: 1 }} />
          {currentCard && <Button title="Delete card" variant="ghost" size="sm" onPress={deleteFlashcard} style={{ flex: 1 }} />}
        </View>
      </Card>

      <Card variant="dark">
        <Text style={{ color: colors.pink, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase', letterSpacing: 0.6 }}>
          Deep Focus Lock
        </Text>
        <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 12 }}>
          Locks the app into a full-screen study shield for a set time. Tap "Finish early" any time to end it.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
          {LOCK_PRESETS.map((m) => (
            <Pill key={m} label={m >= 60 ? `${m / 60} hr` : `${m} min`} active={lockMins === m} onPress={() => setLockMins(m)} />
          ))}
          <Pill label="Custom" active={!LOCK_PRESETS.includes(lockMins)} onPress={pickCustomLock} />
        </View>
        <Button title="Start Deep Focus Lock" size="sm" onPress={startDeepFocus} />
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontSize: 22 }}>🎧</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: palette.text }}>Calming Sounds</Text>
            <Mini>Background audio to study to — plays while you focus.</Mini>
          </View>
          <Button title="Open" variant="ghost" size="sm" onPress={() => router.push('/audio')} style={{ width: 90 }} />
        </View>
      </Card>

      <Card style={{ alignItems: 'center' }}>
        <Mini style={{ marginBottom: 10 }}>Can't decide? Spin the study wheel</Mini>
        <SpinWheel
          ref={wheelRef}
          subjects={study.wheelSubjects}
          spinning={spinning}
          onSpinStart={() => setSpinning(true)}
          onResult={(subject) => {
            setWheelResult(subject);
            setSpinning(false);
            setStudy((prev) => ({ ...prev, wheelSpinsCount: prev.wheelSpinsCount + 1 }));
          }}
        />
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 18, color: colors.roseDeep, marginVertical: 10, minHeight: 24 }}>
          {wheelResult ? wheelResult : spinning ? '…' : 'Give it a spin →'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
          <Button title="Spin" size="sm" onPress={spinWheel} loading={spinning} style={{ flex: 1 }} />
          <Button title="Edit subjects" icon="pencil" variant="ghost" size="sm" onPress={editSubjects} style={{ flex: 1 }} />
        </View>
      </Card>

      <SectionLabel>Today's study goals</SectionLabel>
      {overdueGoalCount > 0 && (
        <Mini color={colors.rose} style={{ marginHorizontal: 4, marginBottom: 6 }}>
          {overdueGoalCount} goal{overdueGoalCount === 1 ? '' : 's'} past their deadline — tackle one today
        </Mini>
      )}
      <Card style={{ paddingVertical: 4, paddingHorizontal: 20 }}>
        {study.goals.map((g) => (
          <CheckItem
            key={g.id}
            label={g.text}
            subLabel={
              !g.done && daysRemainingLabel(g.dueDate) ? (
                <Mini color={daysRemainingLabel(g.dueDate) === 'Overdue' ? colors.rose : palette.textMuted}>
                  {daysRemainingLabel(g.dueDate)}
                </Mini>
              ) : undefined
            }
            done={g.done}
            onToggle={() => toggleGoal(g.id)}
            onDelete={() => deleteGoal(g.id)}
            rightSlot={
              g.photoUri ? (
                <Image source={{ uri: g.photoUri }} style={{ width: 26, height: 26, borderRadius: 6 }} />
              ) : (
                <Icon name="camera" size={17} color={palette.textMuted} />
              )
            }
          />
        ))}
      </Card>
      <Mini style={{ marginHorizontal: 4, marginBottom: 8 }}>
        Tip: tap a goal to attach a photo as proof. It's not AI-checked — just for you, on the honor system.
      </Mini>
      <Button
        title={study.goals.length >= GOAL_LIMIT ? `Goal limit reached (${GOAL_LIMIT})` : '+ Add a study goal'}
        variant="ghost"
        size="sm"
        disabled={study.goals.length >= GOAL_LIMIT}
        onPress={addGoal}
      />

      <Modal visible={lockOpen} animationType="fade" statusBarTranslucent>
        <View style={styles.lockOverlay}>
          {confirmingEarly ? (
            <>
              <AnimatedPet ref={lockPetRef} anim="none" mood="low" accessories={[]} species={species} size={110} />
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 21, color: '#fff', marginTop: 14, textAlign: 'center', maxWidth: 280 }}>
                Are you sure? You'd disappoint {petName}.
              </Text>
              <Text style={{ fontSize: 13, color: 'rgba(255,255,255,.7)', textAlign: 'center', lineHeight: 19, marginTop: 8, maxWidth: 280 }}>
                {petName} was rooting for you to finish this session.
              </Text>
              <Button title="Stay focused" size="sm" onPress={cancelFinishEarly} disabled={finishingEarly} style={{ marginTop: 22, maxWidth: 280 }} />
              <Button title="Finish anyway" variant="ghost" size="sm" onPress={finishEarly} loading={finishingEarly} style={{ marginTop: 10, maxWidth: 280 }} />
            </>
          ) : (
            <>
              <Icon name="lock" size={44} color="#fff" strokeWidth={1.6} />
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 24, color: '#fff', marginTop: 12 }}>Deep Focus</Text>
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 64, color: '#fff', marginVertical: 6 }}>{fmtClock(lockSecondsLeft)}</Text>
              <Text style={{ fontSize: 13, color: 'rgba(255,255,255,.7)', textAlign: 'center', lineHeight: 19, maxWidth: 280 }}>
                Distractions are locked. Stay with your work.
              </Text>
              <Button title="Finish early — I'm done" size="sm" onPress={requestFinishEarly} style={{ marginTop: 24, maxWidth: 280 }} />
            </>
          )}
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  lockOverlay: {
    flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30,
    backgroundColor: '#1A0E14',
  },
});
