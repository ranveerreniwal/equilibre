// ============================================================================
// app/tabs/study.tsx — Study (ORIGINAL.html #s-study: "Academics").
// ----------------------------------------------------------------------------
// A glance at your Pets-tab companion, focus timer, Deep Focus Lock, subject
// picker, verified goals.
// Marking a goal done answers a couple of task-specific reflection questions
// (lib/useTaskVerification.tsx — AI-generated with a template fallback, same
// mechanism Challenges use) instead of the old photo-capture "honor system"
// check — the questions themselves are the honest anti-faking mechanism now,
// not an unreviewed photo.
// ============================================================================

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Modal, StyleSheet, RefreshControl, Animated } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, Pill, CheckItem, usePressScale } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { usePrompt } from '../../lib/usePrompt';
import { useTaskVerification } from '../../lib/useTaskVerification';
import { useLocalState, todayKey } from '../../lib/localStore';
import { useProfile } from '../../lib/useProfile';
import { STUDY_KEY, DEFAULT_STUDY, StudyGoal, Flashcard } from '../../lib/trackers';
import { awardStudyXp, saveGoalReflection, XP } from '../../lib/actions';
import { orderBySchedule, nextReview, isCardDue } from '../../lib/spacedRepetition';
import { PetHandle } from '../../lib/petSystem/motion';
import { SPECIES_INFO, PET_REGISTRY } from '../../lib/petSystem/registry';
import { UserPet, listMyPets } from '../../lib/petSystem/petStore';
import { moodForActivity, MOOD_LABEL } from '../../lib/petSystem/moodEngine';
import { levelForXp } from '../../lib/xp';
import { SpinWheel, SpinWheelHandle } from '../../lib/SpinWheel';
import { CrisisAccess } from '../../lib/CrisisAccess';
import { ScreenEnter } from '../../lib/ScreenEnter';

const POMO_WORK_MIN = 25;
const POMO_BREAK_MIN = 5;
const POMO_ROUNDS = 3;
const TIMER_PRESETS = [25, 45, 60, 90];
const BREAK_PRESETS = [5, 10, 15];
const LOCK_PRESETS = [30, 60, 120];

// Burnout-Proof Pomodoro: a break actively guides the user through something
// restorative instead of just idling on a countdown. Rotates in order across
// successive breaks (by round for Method 1, by a running count for Method 2)
// rather than picking randomly, so the same session doesn't repeat one twice
// in a row and the set feels intentional rather than a slot machine.
const BREAK_ACTIVITIES = [
  { key: 'stretch', glyph: '🧘', title: 'Neck stretch', steps: 'Slowly roll your neck in a circle, then reverse. Drop your chin to your chest and hold for 10 seconds.' },
  { key: 'hydrate', glyph: '💧', title: 'Hydration break', steps: 'Grab a glass of water and drink it slowly — your brain works better hydrated.' },
  { key: 'eyes', glyph: '👀', title: 'Eye rest (20-20-20)', steps: 'Look at something 20 feet away for 20 seconds. Blink a few times to refresh your eyes.' },
];

function fmtClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// Shown while a species' lazy-loaded component resolves (PET_REGISTRY
// entries are React.lazy — see lib/petSystem/registry.ts). In dev mode this
// can take over a second on a species' first load (833 modules for Fox
// alone), so a bare empty circle reads as broken — the emoji gives an
// instant, recognizable placeholder for basically free.
function PetFallback({ size, emoji }: { size: number; emoji: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.blushDeep, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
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
  const { prompt, Prompt } = usePrompt();
  const { verify, TaskVerificationModal } = useTaskVerification();
  const { profile, refresh: refreshProfile } = useProfile();
  const flashcardScale = usePressScale();
  const [study, setStudy] = useLocalState(STUDY_KEY, DEFAULT_STUDY);

  // The Study companion is now the Pets tab's active pet (server-backed,
  // see lib/petSystem/petStore.ts) — Study only shows a small glance at it
  // and no longer owns species/name/trick state itself. Deep Focus Lock
  // below still needs the real component (for its sad-reaction), so this
  // fetch stays even though Study no longer renders a full pet card.
  const [myPets, setMyPets] = useState<UserPet[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const loadPet = useCallback(async () => {
    const res = await listMyPets();
    if (res.ok) setMyPets(res.data);
  }, []);
  // Cross-tab sync gap (beta-testing finding, Aug 2026): useProfile() only
  // fetches once on mount, and tab screens stay mounted once visited — so
  // switching the active companion on the Pets tab, then coming here,
  // showed the OLD companion's glance until this screen happened to fully
  // unmount and remount. Refetching profile.activePetId on focus too.
  useFocusEffect(useCallback(() => { loadPet(); refreshProfile(); }, [loadPet, refreshProfile]));
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadPet();
    setRefreshing(false);
  }, [loadPet]);
  const activePet = myPets.find((p) => p.id === profile?.activePetId) ?? null;
  const ActivePetComponent = activePet ? PET_REGISTRY[activePet.species_key] : null;
  // Real activity, not lifetime XP: a real completed session today + the
  // real server streak, nothing invented.
  const studyMinutesToday = study.focusMinutesByDay[todayKey()] ?? 0;
  const mood = moodForActivity(studyMinutesToday, profile?.streak ?? 0);

  // ---- study method 1: Pomodoro timer — FIXED 25min work / 5min break x 3
  // rounds, auto-advancing, no length pickers at all. Sequence: work(1) ->
  // break(1) -> work(2) -> break(2) -> work(3) -> complete (no trailing
  // break after the last round).
  const [pomoPhase, setPomoPhase] = useState<'work' | 'break' | 'complete'>('work');
  const [pomoRound, setPomoRound] = useState(1);
  const [pomoSecondsLeft, setPomoSecondsLeft] = useState(POMO_WORK_MIN * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const pomoTickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (pomoRunning && pomoPhase !== 'complete') {
      pomoTickRef.current = setInterval(() => {
        setPomoSecondsLeft((s) => {
          if (s <= 1) {
            if (pomoTickRef.current) clearInterval(pomoTickRef.current);
            if (pomoPhase === 'work') {
              setStudy((prev) => {
                const key = todayKey();
                return {
                  ...prev,
                  focusMinutesByDay: { ...prev.focusMinutesByDay, [key]: (prev.focusMinutesByDay[key] ?? 0) + POMO_WORK_MIN },
                  focusSessionsCount: prev.focusSessionsCount + 1,
                };
              });
              awardStudyXp('study_pomodoro').then((res) => {
                show(res.ok && res.data.xpAwarded ? `Work session done — +${XP.study_pomodoro} XP` : 'Work session done', 'success');
              });
              if (pomoRound >= POMO_ROUNDS) {
                setPomoPhase('complete');
                setPomoRunning(false);
                show('Pomodoro session complete — nice work!', 'success');
                return 0;
              }
              setPomoPhase('break');
              return POMO_BREAK_MIN * 60;
            }
            // Break just ended — advance into the next round's work phase.
            setPomoRound((r) => r + 1);
            setPomoPhase('work');
            show('Break over — back to focus', 'success');
            return POMO_WORK_MIN * 60;
          }
          return s - 1;
        });
      }, 1000);
    }
    return () => { if (pomoTickRef.current) clearInterval(pomoTickRef.current); };
  }, [pomoRunning, pomoPhase, pomoRound]);

  function togglePomo() { setPomoRunning((r) => !r); }
  function resetPomo() {
    setPomoRunning(false);
    setPomoPhase('work');
    setPomoRound(1);
    setPomoSecondsLeft(POMO_WORK_MIN * 60);
  }

  // ---- study method 2: Custom timer — the ONLY place lengths adjust.
  // Separate work/break lengths, cycles work<->break indefinitely (no fixed
  // round count — that's Method 1's distinguishing trait) until paused.
  const [customWorkMins, setCustomWorkMins] = useState(25);
  const [customBreakMins, setCustomBreakMins] = useState(5);
  const [customPhase, setCustomPhase] = useState<'work' | 'break'>('work');
  const [customSecondsLeft, setCustomSecondsLeft] = useState(25 * 60);
  const [customRunning, setCustomRunning] = useState(false);
  // Method 2 has no fixed round count to index off of (unlike Method 1's
  // pomoRound), so a simple running tally stands in for "which break is this".
  const [customBreakCount, setCustomBreakCount] = useState(0);
  const customTickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (customRunning) {
      customTickRef.current = setInterval(() => {
        setCustomSecondsLeft((s) => {
          if (s <= 1) {
            if (customTickRef.current) clearInterval(customTickRef.current);
            if (customPhase === 'work') {
              setStudy((prev) => {
                const key = todayKey();
                return {
                  ...prev,
                  focusMinutesByDay: { ...prev.focusMinutesByDay, [key]: (prev.focusMinutesByDay[key] ?? 0) + customWorkMins },
                  focusSessionsCount: prev.focusSessionsCount + 1,
                };
              });
              setCustomPhase('break');
              setCustomBreakCount((c) => c + 1);
              awardStudyXp('study_pomodoro').then((res) => {
                show(res.ok && res.data.xpAwarded ? `Work session done — +${XP.study_pomodoro} XP, break time` : 'Work session done — break time', 'success');
              });
              return customBreakMins * 60;
            }
            setCustomPhase('work');
            show('Break over — back to focus', 'success');
            return customWorkMins * 60;
          }
          return s - 1;
        });
      }, 1000);
    }
    return () => { if (customTickRef.current) clearInterval(customTickRef.current); };
  }, [customRunning, customPhase, customWorkMins, customBreakMins]);

  function selectWorkLength(mins: number) {
    setCustomWorkMins(mins);
    setCustomPhase('work');
    setCustomSecondsLeft(mins * 60);
    setCustomRunning(false);
  }
  function selectBreakLength(mins: number) {
    // Mirrors selectWorkLength exactly — previously this only updated the
    // visible countdown if you happened to already be mid-break, so tapping
    // a break preset from the (far more common) idle work view looked like
    // it did nothing at all, even though the value was silently recorded.
    setCustomBreakMins(mins);
    setCustomPhase('break');
    setCustomSecondsLeft(mins * 60);
    setCustomRunning(false);
  }
  function toggleCustom() { setCustomRunning((r) => !r); }
  function resetCustom() {
    setCustomRunning(false);
    setCustomPhase('work');
    setCustomSecondsLeft(customWorkMins * 60);
  }
  function promptCustomWorkLength() {
    prompt('Custom work length', 'e.g. "1h 30m", "90", or "2:15"', (text) => {
      const mins = parseCustomDuration(text ?? '');
      if (!mins || mins <= 0) return show('Could not read that duration', 'error');
      selectWorkLength(mins);
    });
  }
  function promptCustomBreakLength() {
    prompt('Custom break length', 'e.g. "10", or "2:15"', (text) => {
      const mins = parseCustomDuration(text ?? '');
      if (!mins || mins <= 0) return show('Could not read that duration', 'error');
      selectBreakLength(mins);
    });
  }

  // ---- deep focus lock ----
  const [lockMins, setLockMins] = useState(30);
  function pickCustomLock() {
    prompt('Custom lock length', 'e.g. "1h 30m", "90", or "2:15"', (text) => {
      const mins = parseCustomDuration(text ?? '');
      if (!mins || mins <= 0) return show('Could not read that duration', 'error');
      setLockMins(mins);
    });
  }
  const [lockOpen, setLockOpen] = useState(false);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(30 * 60);
  const lockTickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Resume a lock that was still running when the app was last closed.
  // Plain component state meant force-quitting during a lock silently
  // escaped it — no lock, no record, defeating the whole "no exit button"
  // point for exactly the phone-addicted users it's for. study.lockEndsAt
  // is a real persisted timestamp, so it survives a full app restart. If
  // the lock's duration already fully elapsed while the app was closed,
  // complete it immediately (same reward as finishing normally) instead of
  // silently discarding it or showing a confusing already-expired timer.
  useEffect(() => {
    if (lockOpen || !study.lockEndsAt) return;
    const remaining = study.lockEndsAt - Date.now();
    if (remaining <= 0) {
      setStudy((prev) => ({ ...prev, lockEndsAt: null, focusSessionsCount: prev.focusSessionsCount + 1 }));
      awardStudyXp('study_deep_focus').then((res) => {
        show(res.ok && res.data.xpAwarded ? `Deep Focus complete — +${XP.study_deep_focus} XP` : 'Deep Focus complete', 'success');
      });
    } else {
      setLockSecondsLeft(Math.ceil(remaining / 1000));
      setLockOpen(true);
    }
  }, [study.lockEndsAt]);

  useEffect(() => {
    if (lockOpen) {
      lockTickRef.current = setInterval(() => {
        // Recomputed from the real end timestamp each tick, not decremented
        // in place — a setInterval counter pauses while the JS thread is
        // backgrounded, so a "25 minute" session could run long or short
        // depending on how long the app sat backgrounded mid-tick.
        const remaining = study.lockEndsAt ? study.lockEndsAt - Date.now() : 0;
        if (remaining <= 0) {
          if (lockTickRef.current) clearInterval(lockTickRef.current);
          setLockOpen(false);
          setStudy((prev) => ({ ...prev, lockEndsAt: null, focusSessionsCount: prev.focusSessionsCount + 1 }));
          awardStudyXp('study_deep_focus').then((res) => {
            show(res.ok && res.data.xpAwarded ? `Deep Focus complete — +${XP.study_deep_focus} XP` : 'Deep Focus complete', 'success');
          });
        } else {
          setLockSecondsLeft(Math.ceil(remaining / 1000));
        }
      }, 1000);
    }
    return () => { if (lockTickRef.current) clearInterval(lockTickRef.current); };
  }, [lockOpen]);

  function startDeepFocus() {
    const endsAt = Date.now() + lockMins * 60000;
    setStudy((prev) => ({ ...prev, lockEndsAt: endsAt }));
    setLockSecondsLeft(lockMins * 60);
    setConfirmingEarly(false);
    setLockOpen(true);
  }
  const [confirmingEarly, setConfirmingEarly] = useState(false);
  const [finishingEarly, setFinishingEarly] = useState(false);
  const lockPetRef = useRef<PetHandle>(null);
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
    lockPetRef.current?.sadReact();
    setTimeout(() => {
      setFinishingEarly(false);
      setConfirmingEarly(false);
      setLockOpen(false);
      setStudy((prev) => ({ ...prev, lockEndsAt: null }));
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
    prompt(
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

  // ---- study method 2: active-recall flashcards, now with spaced repetition ----
  // (lib/spacedRepetition.ts — research review, Aug 2026). Cards are shown
  // due-first (soonest-due, then not-yet-due) rather than a flat cycle, so
  // "Got it" pushes a card further out and "Still learning" brings it right
  // back — the deck always has something to review even when nothing is
  // strictly due yet.
  const [cardIdx, setCardIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const orderedDeck = orderBySchedule(study.flashcards);
  const safeCardIdx = orderedDeck.length ? Math.min(cardIdx, orderedDeck.length - 1) : 0;
  const currentCard: Flashcard | undefined = orderedDeck[safeCardIdx];
  const currentCardDue = currentCard ? isCardDue(currentCard) : false;

  function stepCard(dir: 1 | -1) {
    setCardFlipped(false);
    setCardIdx((i) => {
      const n = orderedDeck.length;
      if (n === 0) return 0;
      return (i + dir + n) % n;
    });
  }
  function markCard(known: boolean) {
    if (!currentCard) return;
    const { box, dueAt } = nextReview(currentCard, known);
    setStudy((prev) => ({
      ...prev,
      flashcards: prev.flashcards.map((c) => (c.id === currentCard.id ? { ...c, box, dueAt } : c)),
      flashcardsKnownCount: known ? prev.flashcardsKnownCount + 1 : prev.flashcardsKnownCount,
    }));
    stepCard(1);
  }
  function addFlashcard() {
    prompt('Add a flashcard', 'Front — the question or term', (front) => {
      if (!front?.trim()) return;
      prompt('Add a flashcard', 'Back — the answer', (back) => {
        if (!back?.trim()) return;
        const card: Flashcard = { id: `fc-${Date.now()}`, front: front.trim(), back: back.trim(), box: 1, dueAt: 0 };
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
  // Marking a goal done answers a couple of task-specific reflection
  // questions (lib/useTaskVerification.tsx) instead of attaching an
  // unreviewed photo — the questions are the honest check now.
  function toggleGoal(id: string) {
    const goal = study.goals.find((g) => g.id === id);
    if (!goal) return;
    if (goal.done) {
      setStudy((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === id ? { ...g, done: false } : g)),
      }));
      return;
    }
    verify(goal.text, study.wheelSubjects, async (payload) => {
      if (!payload) return; // "Not now" — goal stays pending
      const res = await saveGoalReflection(goal.text, payload);
      if (!res.ok) return show(res.error, 'error');
      completeGoal(id, !payload.skipped);
    });
  }

  function completeGoal(id: string, verified: boolean) {
    const goal = study.goals.find((g) => g.id === id);
    const firstTime = !!goal && !goal.xpAwarded;
    setStudy((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === id ? { ...g, done: true, verified, xpAwarded: g.xpAwarded || firstTime } : g)),
    }));
    if (firstTime) {
      awardStudyXp('study_goal').then((res) => {
        show(res.ok && res.data.xpAwarded ? `Marked done — +${XP.study_goal} XP` : 'Marked done', 'success');
      });
    } else {
      show('Marked done', 'success');
    }
  }
  function deleteGoal(id: string) {
    setStudy((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
  }
  const GOAL_LIMIT = 12;
  function addGoal() {
    if (study.goals.length >= GOAL_LIMIT) {
      return show(`You've reached the ${GOAL_LIMIT}-goal limit — clear one out first`, 'error');
    }
    prompt('Add a study goal', undefined, (text) => {
      if (!text?.trim()) return;
      const goalText = text.trim();
      prompt(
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
  const petLevel = levelForXp(profile?.xp ?? 0);
  const overdueGoalCount = study.goals.filter((g) => !g.done && daysRemainingLabel(g.dueDate) === 'Overdue').length;

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. Prompt and
          TaskVerificationModal are unaffected — both use a real <Modal>. */}
      <Feedback />
      <ScrollView
        style={{ backgroundColor: palette.bg }}
        contentContainerStyle={styles.wrap}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.accent} />}
      >
      <Prompt />
      <TaskVerificationModal />
      <View style={styles.header}>
        <View style={[styles.catLogo, { backgroundColor: colors.catStudy }]}>
          <Icon name="academics" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Academics</Text>
      </View>

      {/* The full pet experience (hatching, growing, collection, trading)
          moved to its own Pets tab — this is just a glance at your active
          companion for continuity, not the whole feature duplicated here. */}
      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Your companion</Mini>
        {activePet && ActivePetComponent ? (
          <>
            <Suspense fallback={<PetFallback size={90} emoji={SPECIES_INFO[activePet.species_key].emoji} />}>
              <ActivePetComponent mood={mood} size={90} />
            </Suspense>
            <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 18, color: palette.text, marginTop: 4 }}>{activePet.nickname}</Text>
            <Mini style={{ marginTop: 2 }}>Level {petLevel} · {MOOD_LABEL[mood]}</Mini>
          </>
        ) : (
          <Text style={{ color: palette.text, marginTop: 8, textAlign: 'center' }}>No companion yet — hatch one in the Pets tab.</Text>
        )}
        <Button title="Visit Pets" variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/tabs/pets')} style={{ marginTop: 10 }} />
      </Card>

      <Card>
        <Mini style={{ textAlign: 'center' }}>Study method 1 · Pomodoro</Mini>
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 56, color: pomoPhase === 'break' ? palette.good : palette.text }}>
            {fmtClock(pomoSecondsLeft)}
          </Text>
          <Mini style={{ marginTop: 2, textTransform: 'uppercase', letterSpacing: 1 }}>
            {pomoPhase === 'complete'
              ? 'Session complete!'
              : `${pomoPhase === 'work' ? 'Work' : 'Break'} · Round ${pomoRound} of ${POMO_ROUNDS}`}
          </Mini>
        </View>
        {pomoPhase === 'break' && (() => {
          const activity = BREAK_ACTIVITIES[(pomoRound - 1) % BREAK_ACTIVITIES.length];
          return (
            <View style={{ backgroundColor: palette.surfaceAlt, borderRadius: 14, padding: 14, marginBottom: 4, alignItems: 'center' }}>
              <Text style={{ fontSize: 26 }}>{activity.glyph}</Text>
              <Text style={{ fontWeight: '700', color: palette.text, marginTop: 4 }}>{activity.title}</Text>
              <Mini style={{ textAlign: 'center', marginTop: 4 }}>{activity.steps}</Mini>
            </View>
          );
        })()}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <Button
            title={pomoRunning ? 'Pause' : 'Start'}
            size="sm"
            fullWidth={false}
            onPress={togglePomo}
            disabled={pomoPhase === 'complete'}
            style={{ flex: 1 }}
          />
          <Button title="Reset" variant="ghost" size="sm" fullWidth={false} onPress={resetPomo} style={{ flex: 1 }} />
        </View>
      </Card>

      <Card>
        <Mini style={{ textAlign: 'center' }}>Study method 2 · Custom timer</Mini>
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 56, color: customPhase === 'break' ? palette.good : palette.text }}>
            {fmtClock(customSecondsLeft)}
          </Text>
          <Mini style={{ marginTop: 2, textTransform: 'uppercase', letterSpacing: 1 }}>
            {customPhase === 'break'
              ? (customRunning ? 'Break — relax' : 'Break paused')
              : (customRunning ? 'Focusing…' : 'Pick a length below')}
          </Mini>
        </View>
        {customPhase === 'break' && (() => {
          const activity = BREAK_ACTIVITIES[customBreakCount % BREAK_ACTIVITIES.length];
          return (
            <View style={{ backgroundColor: palette.surfaceAlt, borderRadius: 14, padding: 14, marginBottom: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 26 }}>{activity.glyph}</Text>
              <Text style={{ fontWeight: '700', color: palette.text, marginTop: 4 }}>{activity.title}</Text>
              <Mini style={{ textAlign: 'center', marginTop: 4 }}>{activity.steps}</Mini>
            </View>
          );
        })()}
        <Mini style={{ marginBottom: 4 }}>Work length</Mini>
        {/* paddingRight: on load this row sits right where the persistent
            crisis-access FAB rests on tab screens, and with 4 presets +
            Custom filling the row edge-to-edge, the last pill (90 min) was
            landing directly under the button. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', paddingRight: 48 }}>
          {TIMER_PRESETS.map((m) => (
            <Pill key={m} label={`${m} min`} active={customWorkMins === m} onPress={() => selectWorkLength(m)} />
          ))}
          <Pill label="Custom" active={!TIMER_PRESETS.includes(customWorkMins)} onPress={promptCustomWorkLength} />
        </View>
        <Mini style={{ marginTop: 10, marginBottom: 4 }}>Break length</Mini>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
          {BREAK_PRESETS.map((m) => (
            <Pill key={m} label={`${m} min`} active={customBreakMins === m} onPress={() => selectBreakLength(m)} />
          ))}
          <Pill label="Custom" active={!BREAK_PRESETS.includes(customBreakMins)} onPress={promptCustomBreakLength} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Button title={customRunning ? 'Pause' : 'Start'} size="sm" fullWidth={false} onPress={toggleCustom} style={{ flex: 1 }} />
          <Button title="Reset" variant="ghost" size="sm" fullWidth={false} onPress={resetCustom} style={{ flex: 1 }} />
        </View>
      </Card>

      <Card>
        <Mini style={{ textAlign: 'center' }}>Active recall flashcards</Mini>
        {currentCard ? (
          <>
            <Pressable
              onPress={() => setCardFlipped((f) => !f)}
              onPressIn={flashcardScale.onPressIn}
              onPressOut={flashcardScale.onPressOut}
              accessibilityRole="button"
              accessibilityLabel={cardFlipped ? `Answer: ${currentCard.back}` : `Question: ${currentCard.front}`}
              accessibilityHint="Double tap to flip the card"
            >
              <Animated.View
                style={{
                  minHeight: 130, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: palette.surfaceAlt, borderRadius: 16, marginVertical: 10, padding: 16,
                  transform: [{ scale: flashcardScale.scale }],
                }}
              >
              <Mini>{cardFlipped ? 'Answer' : 'Question'} · {safeCardIdx + 1}/{orderedDeck.length}</Mini>
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 19, color: palette.text, textAlign: 'center', marginTop: 8 }}>
                {cardFlipped ? currentCard.back : currentCard.front}
              </Text>
              <Mini style={{ marginTop: 10 }}>
                {currentCardDue ? 'Due now' : `Box ${currentCard.box ?? 1} · reviewed early`} · Tap to flip
              </Mini>
              </Animated.View>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="‹" variant="ghost" size="sm" onPress={() => stepCard(-1)} style={{ width: 44 }} />
              <Button title="Still learning" variant="ghost" size="sm" fullWidth={false} onPress={() => markCard(false)} style={{ flex: 1 }} />
              <Button title="Got it" size="sm" fullWidth={false} onPress={() => markCard(true)} style={{ flex: 1 }} />
              <Button title="›" variant="ghost" size="sm" onPress={() => stepCard(1)} style={{ width: 44 }} />
            </View>
          </>
        ) : (
          <Mini style={{ textAlign: 'center', marginVertical: 20 }}>No flashcards yet — add your first below.</Mini>
        )}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <Button title="+ Add flashcard" variant="ghost" size="sm" fullWidth={false} onPress={addFlashcard} style={{ flex: 1 }} />
          {currentCard && <Button title="Delete card" variant="ghost" size="sm" fullWidth={false} onPress={deleteFlashcard} style={{ flex: 1 }} />}
        </View>
      </Card>

      <Card variant="dark">
        <Text style={{ color: colors.pink, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase', letterSpacing: 0.6 }}>
          Deep Focus Lock
        </Text>
        <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 12 }}>
          Puts up a full-screen study shield for a set time — no exit button, just a "Finish early" that makes you confirm first.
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
          <View style={[styles.catLogo, { backgroundColor: colors.catStudy }]}>
            <Icon name="headphones" size={19} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: palette.text }}>Calming Sounds</Text>
            <Mini>Background audio to study to — plays while you focus.</Mini>
          </View>
          <Button title="Open" variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/audio')} style={{ marginVertical: 0 }} />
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
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 18, color: palette.accent, marginVertical: 10, minHeight: 24 }}>
          {wheelResult ? wheelResult : spinning ? '…' : 'Give it a spin →'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
          <Button title="Spin" size="sm" fullWidth={false} onPress={spinWheel} loading={spinning} style={{ flex: 1 }} />
          <Button title="Edit subjects" icon="pencil" variant="ghost" size="sm" fullWidth={false} onPress={editSubjects} style={{ flex: 1 }} />
        </View>
      </Card>

      <SectionLabel>Today's study goals</SectionLabel>
      {overdueGoalCount > 0 && (
        <Mini color={palette.accent} style={{ marginHorizontal: 4, marginBottom: 6 }}>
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
                <Mini color={daysRemainingLabel(g.dueDate) === 'Overdue' ? palette.accent : palette.textMuted}>
                  {daysRemainingLabel(g.dueDate)}
                </Mini>
              ) : undefined
            }
            done={g.done}
            onToggle={() => toggleGoal(g.id)}
            onDelete={() => deleteGoal(g.id)}
          />
        ))}
      </Card>
      <Mini style={{ marginHorizontal: 4, marginBottom: 8 }}>
        Tip: tap a goal to answer a couple quick questions and lock it in.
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
              {activePet && ActivePetComponent ? (
                <Suspense fallback={<PetFallback size={110} emoji={SPECIES_INFO[activePet.species_key].emoji} />}>
                  <ActivePetComponent ref={lockPetRef} mood="sleepy" sad size={110} />
                </Suspense>
              ) : (
                <Icon name="lock" size={44} color="#fff" strokeWidth={1.6} />
              )}
              <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 21, color: '#fff', marginTop: 14, textAlign: 'center', maxWidth: 280 }}>
                {activePet ? `Are you sure? You'd disappoint ${activePet.nickname}.` : 'Are you sure you want to finish early?'}
              </Text>
              <Text style={{ fontSize: 13, color: 'rgba(255,255,255,.7)', textAlign: 'center', lineHeight: 19, marginTop: 8, maxWidth: 280 }}>
                {activePet ? `${activePet.nickname} was rooting for you to finish this session.` : 'You were rooting for yourself to finish this session.'}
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
                Stay with your work — exiting early needs a confirm.
              </Text>
              <Button title="Finish early — I'm done" size="sm" onPress={requestFinishEarly} style={{ marginTop: 24, maxWidth: 280 }} />
            </>
          )}
        </View>
        {/* RN's Modal renders in its own native layer above everything else,
            including the app-root-mounted CrisisAccess — without a second
            instance here, the one safety exception to "no exit button"
            would be invisible for the whole lock duration. */}
        <CrisisAccess />
      </Modal>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  lockOverlay: {
    flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30,
    backgroundColor: '#1A0E14',
  },
});
