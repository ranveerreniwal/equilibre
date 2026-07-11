// ============================================================================
// app/tabs/study.tsx — Study (ORIGINAL.html #s-study: "Academics").
// ----------------------------------------------------------------------------
// Study pet, focus timer, Deep Focus Lock, subject picker, photo-verified
// goals. No Anthropic key yet, so "photo verification" is a working non-AI
// fallback: tapping it marks the goal done immediately with an honest note
// that real photo/AI verification isn't wired up yet (CLAUDE.md rule).
// ============================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Modal, Alert, StyleSheet } from 'react-native';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, Pill, CheckItem } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { useLocalState } from '../../lib/localStore';
import { STUDY_KEY, DEFAULT_STUDY, StudyGoal } from '../../lib/trackers';
import { PetAvatar } from '../../lib/PetAvatar';
import { getPetMood, PetMood } from '../../lib/pet';

const TIMER_PRESETS = [25, 45, 60, 90];
const LOCK_PRESETS = [30, 60, 120];
const MOOD_LABEL: Record<PetMood, string> = {
  happy: 'thriving', content: 'content', low: 'a bit low', neutral: 'very lazy',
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
  const { show, Feedback } = useFeedback();
  const [study, setStudy] = useLocalState(STUDY_KEY, DEFAULT_STUDY);
  const [petMood, setPetMood] = useState<PetMood>('neutral');
  const [petName, setPetName] = useState('Bao');

  useEffect(() => { getPetMood().then(setPetMood); }, []);

  // ---- focus timer ----
  const [timerMins, setTimerMins] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (running) {
      tickRef.current = setInterval(() => {
        setSecondsLeft((s) => {
          if (s <= 1) {
            if (tickRef.current) clearInterval(tickRef.current);
            setRunning(false);
            setStudy((prev) => ({ ...prev, focusMinutesToday: prev.focusMinutesToday + timerMins }));
            show('Focus session complete', 'success');
            return 0;
          }
          return s - 1;
        });
      }, 1000);
    }
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  function pickTimer(mins: number) {
    setTimerMins(mins);
    setSecondsLeft(mins * 60);
    setRunning(false);
  }
  function toggleTimer() { setRunning((r) => !r); }
  function resetTimer() { setRunning(false); setSecondsLeft(timerMins * 60); }
  function pickCustomTimer() {
    Alert.prompt?.('Custom length', 'e.g. "1h 30m", "90", or "2:15"', (text) => {
      const mins = parseCustomDuration(text ?? '');
      if (!mins || mins <= 0) return show('Could not read that duration', 'error');
      pickTimer(mins);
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
    setLockOpen(true);
  }
  function finishEarly() {
    // Non-AI fallback: no photo verification pipeline configured yet, so we
    // trust the tap and unlock immediately rather than blocking on a feature
    // that doesn't exist.
    setLockOpen(false);
    show('Unlocked — nice work', 'success');
  }

  // ---- subject wheel (slot-cycle spin; no Anthropic/vision key needed) ----
  const [spinning, setSpinning] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [wheelResult, setWheelResult] = useState<string | null>(null);

  function spinWheel() {
    if (spinning || study.wheelSubjects.length === 0) return;
    setSpinning(true);
    setWheelResult(null);
    const subjects = study.wheelSubjects;
    const finalIndex = Math.floor(Math.random() * subjects.length);
    let step = 0;
    const totalSteps = 18 + finalIndex;
    function tick() {
      setHighlightIdx(step % subjects.length);
      step++;
      if (step < totalSteps) {
        const delay = 60 + (step / totalSteps) * 180;
        setTimeout(tick, delay);
      } else {
        setHighlightIdx(finalIndex);
        setWheelResult(subjects[finalIndex]);
        setSpinning(false);
      }
    }
    tick();
  }

  function editSubjects() {
    Alert.prompt?.('Add a subject', 'What should go on the wheel?', (text) => {
      if (!text?.trim()) return;
      setStudy((prev) => ({ ...prev, wheelSubjects: [...prev.wheelSubjects, text.trim()] }));
    });
  }

  // ---- study goals ----
  function toggleGoal(id: string) {
    const goal = study.goals.find((g) => g.id === id);
    if (goal && !goal.done) {
      show('Marked done — real photo verification is coming soon', 'success');
    }
    setStudy((prev) => ({ ...prev, goals: prev.goals.map((g) => (g.id === id ? { ...g, done: !g.done } : g)) }));
  }
  function deleteGoal(id: string) {
    setStudy((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
  }
  function addGoal() {
    Alert.prompt?.('Add a study goal', undefined, (text) => {
      if (!text?.trim()) return;
      const goal: StudyGoal = { id: `g-${Date.now()}`, text: text.trim(), done: false };
      setStudy((prev) => ({ ...prev, goals: [...prev.goals, goal] }));
    });
  }
  function renamePet() {
    Alert.prompt?.('Change pet name', undefined, (text) => {
      if (text?.trim()) setPetName(text.trim());
    });
  }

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
        <PetAvatar mood={petMood} accessories={[]} size={110} />
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: palette.text, marginTop: 4 }}>{petName}</Text>
        <Mini style={{ marginTop: 2 }}>Level 1 · {MOOD_LABEL[petMood]} · fed by your XP</Mini>
        <Button title="Change pet" variant="ghost" size="sm" onPress={renamePet} style={{ marginTop: 10, width: 160 }} />
      </Card>

      <Card>
        <Mini style={{ textAlign: 'center' }}>Focus timer</Mini>
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 56, color: palette.text }}>{fmtClock(secondsLeft)}</Text>
          <Mini style={{ marginTop: 2, textTransform: 'uppercase', letterSpacing: 1 }}>{running ? 'Focusing…' : 'Pick a length below'}</Mini>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
          {TIMER_PRESETS.map((m) => (
            <Pill key={m} label={`${m} min`} active={timerMins === m} onPress={() => pickTimer(m)} />
          ))}
          <Pill label="Custom" active={!TIMER_PRESETS.includes(timerMins)} onPress={pickCustomTimer} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
          <Button title={running ? 'Pause' : 'Start focus'} size="sm" onPress={toggleTimer} style={{ flex: 1 }} />
          <Button title="Reset" variant="ghost" size="sm" onPress={resetTimer} style={{ flex: 1 }} />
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

      <Card style={{ alignItems: 'center' }}>
        <Mini style={{ marginBottom: 6 }}>Can't decide? Spin the study wheel</Mini>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginVertical: 8 }}>
          {study.wheelSubjects.map((s, i) => (
            <View
              key={s}
              style={{
                paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999,
                backgroundColor: spinning && highlightIdx === i ? colors.rose : colors.blush,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: spinning && highlightIdx === i ? '#fff' : colors.roseDeep }}>{s}</Text>
            </View>
          ))}
        </View>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 18, color: colors.roseDeep, marginBottom: 10, minHeight: 24 }}>
          {wheelResult ? wheelResult : spinning ? '…' : 'Give it a spin →'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
          <Button title="Spin" size="sm" onPress={spinWheel} loading={spinning} style={{ flex: 1 }} />
          <Button title="Edit subjects" icon="pencil" variant="ghost" size="sm" onPress={editSubjects} style={{ flex: 1 }} />
        </View>
      </Card>

      <SectionLabel>Today's study goals</SectionLabel>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 20 }}>
        {study.goals.map((g) => (
          <CheckItem
            key={g.id}
            label={g.text}
            done={g.done}
            onToggle={() => toggleGoal(g.id)}
            onDelete={() => deleteGoal(g.id)}
            rightSlot={<Icon name="camera" size={17} color={colors.mauveSoft} />}
          />
        ))}
      </Card>
      <Mini style={{ marginHorizontal: 4, marginBottom: 8 }}>
        Tip: photo verification is coming soon — for now, tap a goal to mark it done.
      </Mini>
      <Button title="+ Add a study goal" variant="ghost" size="sm" onPress={addGoal} />

      <Modal visible={lockOpen} animationType="fade" statusBarTranslucent>
        <View style={styles.lockOverlay}>
          <Icon name="lock" size={44} color="#fff" strokeWidth={1.6} />
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 24, color: '#fff', marginTop: 12 }}>Deep Focus</Text>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 64, color: '#fff', marginVertical: 6 }}>{fmtClock(lockSecondsLeft)}</Text>
          <Text style={{ fontSize: 13, color: 'rgba(255,255,255,.7)', textAlign: 'center', lineHeight: 19, maxWidth: 280 }}>
            Distractions are locked. Stay with your work.
          </Text>
          <Button title="Finish early — I'm done" size="sm" onPress={finishEarly} style={{ marginTop: 24, maxWidth: 280 }} />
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
