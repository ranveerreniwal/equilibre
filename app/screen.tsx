// ============================================================================
// app/screen.tsx — Technology (ORIGINAL.html #s-screen). New screen:
// screen-time logging, 7-day chart, top apps, focus mode, "Touch Grass"
// mission with GPS check-in. Local tracker via lib/trackers.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Modal, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, CheckItem, BackButton, AnimatedNumber } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors, typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useLocalState, todayKey } from '../lib/localStore';
import { SCREEN_KEY, DEFAULT_SCREEN } from '../lib/trackers';
import { currentTimeBand } from '../lib/timeOfDay';
import { Moon } from '../lib/recovery/Moon';
import { CrisisAccess } from '../lib/CrisisAccess';
import { TECHNOLOGY_MILESTONES, currentTechnologyMilestones, currentReducedUseStreak } from '../lib/recovery/technologyTimeline';
import { useMilestoneCelebration, MilestoneCelebrationBanner } from '../lib/recovery/MilestoneCelebration';
import { ScreenEnter } from '../lib/ScreenEnter';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
// Daytime missions are genuinely outdoor — that's the point of "Touch
// Grass." Late at night (9pm-5am) that's not a reasonable ask (curfews,
// safety, it's dark out), so a separate indoor-friendly set swaps in
// instead of literally telling someone to go outside at 11pm.
const MISSIONS = [
  'Take a 15-minute walk', 'Sit outside for 10 minutes', 'Water a plant',
  'Look at the sky for 2 minutes', 'Do 10 minutes of stretching outdoors',
];
const NIGHT_MISSIONS = [
  'Look out a window for 2 minutes', 'Do 10 minutes of stretching indoors',
  'Water a plant', 'Tidy one small corner of your room', 'Write down 3 things you can hear right now',
];
function missionPool(): string[] {
  return currentTimeBand() === 'lateNight' ? NIGHT_MISSIONS : MISSIONS;
}

function last7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

export default function ScreenTimeScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const [screenState, setScreenState] = useLocalState(SCREEN_KEY, DEFAULT_SCREEN);
  const [mission, setMission] = useState(() => {
    const pool = missionPool();
    return pool[new Date().getDate() % pool.length];
  });
  const [gpsStatus, setGpsStatus] = useState('');
  const [focusOpen, setFocusOpen] = useState(false);

  const week = last7Days();
  const today = todayKey();
  const todayMinutes = screenState.logs[today] ?? 0;
  const maxMinutes = Math.max(60, ...week.map((d) => screenState.logs[d] ?? 0));
  const missionDone = !!screenState.missionDone[today];
  // Same reasoning as vaping.tsx's chart: every unlogged day still renders a
  // small non-zero stub bar, so a week with nothing logged at all reads as
  // a wall of tiny stubs with no context — looks broken rather than empty.
  const anyLoggedThisWeek = week.some((d) => (screenState.logs[d] ?? 0) > 0);

  // Rolling average of every previously logged day (not just the last 7),
  // matching ORIGINAL.html's comparison — lower than your own average is
  // good, not "lower is always good" against some fixed target.
  const priorDays = Object.keys(screenState.logs).filter((d) => d !== today);
  const rollingAvg = priorDays.length
    ? Math.round(priorDays.reduce((sum, d) => sum + screenState.logs[d], 0) / priorDays.length)
    : null;
  const delta = rollingAvg != null && todayMinutes > 0 ? todayMinutes - rollingAvg : null;
  // Screen time isn't abstinence — there's no "quit" here, just staying
  // below your own recent average (same comparison as `delta` above). See
  // lib/recovery/technologyTimeline.ts for why this streak logic differs
  // from Tobacco/Alcohol's.
  const reducedUseStreak = currentReducedUseStreak(screenState.logs, rollingAvg);
  const { reached: reachedTechMilestone, next: nextTechMilestone } = currentTechnologyMilestones(reducedUseStreak);
  const celebratingMilestone = useMilestoneCelebration(reachedTechMilestone?.id);

  function formatMilestoneEta(targetDays: number, currentDays: number): string {
    const remaining = targetDays - currentDays;
    if (remaining <= 0) return '';
    const wholeDays = Math.ceil(remaining);
    return `in ${wholeDays} day${wholeDays === 1 ? '' : 's'}`;
  }

  function logScreenTime() {
    prompt('Log screen time', 'Minutes spent on your phone today', (text) => {
      const mins = parseInt(text ?? '', 10);
      if (!Number.isFinite(mins) || mins < 0) return;
      setScreenState((prev) => ({ ...prev, logs: { ...prev.logs, [today]: mins } }));
      show('Logged', 'success');
    }, 'plain-text', String(todayMinutes || ''));
  }

  function doMission() {
    setScreenState((prev) => ({ ...prev, missionDone: { ...prev.missionDone, [today]: true } }));
  }

  function newMission() {
    const pool = missionPool();
    setMission(pool[Math.floor(Math.random() * pool.length)]);
    setGpsStatus('');
  }

  async function gpsCheckIn() {
    setGpsStatus('Checking…');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      setGpsStatus('Location permission denied.');
      return;
    }
    try {
      // L-09 (security audit): this just proves "you went outside" for a
      // mission — it never needs street-level precision, unlike the tobacco
      // trigger-spot map picker, so it doesn't ask for the device's best fix.
      await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      setGpsStatus('Location captured — nice work on the mission.');
      doMission();
    } catch {
      setGpsStatus('Could not get a location fix — check location services and try again.');
    }
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. Prompt is
          unaffected — it uses a real <Modal>. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Prompt />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <View style={[styles.catLogo, { backgroundColor: colors.catScreen }]}>
          <Icon name="screen" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Technology</Text>
      </View>

      <Card variant="dark" style={{ alignItems: 'center' }}>
        <Text style={{ color: colors.pink, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase' }}>Screen time today</Text>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 44, color: '#fff', marginVertical: 4 }}>
          {todayMinutes > 0 ? (
            <AnimatedNumber value={todayMinutes} formatter={(n) => `${Math.floor(n / 60)}h ${n % 60}m`} />
          ) : '—'}
        </Text>
        {delta != null ? (
          <Mini style={{ color: delta <= 0 ? colors.good : colors.pink }}>
            {delta === 0 ? 'Same as' : delta < 0 ? `↓ ${Math.abs(delta)} min below` : `↑ ${delta} min above`} your average ({rollingAvg} min)
          </Mini>
        ) : (
          <Mini style={{ color: colors.good }}>Tap below to log today's screen time</Mini>
        )}
        {todayMinutes > 0 && (
          <Mini style={{ marginTop: 2 }}>
            At this pace, that's ~{Math.round((todayMinutes * 7) / 6) / 10}h this week
          </Mini>
        )}
        <Button title="Log screen time" size="sm" onPress={logScreenTime} style={{ marginTop: 12, maxWidth: 220 }} />
      </Card>
      <Mini style={{ textAlign: 'center', marginTop: -8, marginBottom: 12, marginHorizontal: 4 }}>
        Phones don't let an app read system screen-time automatically, so log it here (or check your phone's Digital Wellbeing / Screen Time).
      </Mini>

      <Card>
        <Mini style={{ marginBottom: 10 }}>Last 7 days</Mini>
        {!anyLoggedThisWeek && (
          <Mini style={{ textAlign: 'center', marginBottom: 8 }}>Nothing logged yet this week — log today's screen time above.</Mini>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 110, opacity: anyLoggedThisWeek ? 1 : 0.4 }}>
          {week.map((d, i) => {
            const mins = screenState.logs[d] ?? 0;
            const height = Math.max(6, (mins / maxMinutes) * 100);
            const isToday = d === today;
            return (
              <View key={d} style={{ flex: 1, alignItems: 'center' }}>
                <View style={{ width: '100%', height: '100%', justifyContent: 'flex-end' }}>
                  <View style={{ height: `${height}%`, backgroundColor: isToday ? palette.accent : palette.surfaceAlt, borderRadius: 6 }} />
                </View>
                <Mini style={{ marginTop: 6 }}>{DAY_LETTERS[i]}</Mini>
              </View>
            );
          })}
        </View>
      </Card>

      <SectionLabel>Your recovery</SectionLabel>
      <Card style={{ alignItems: 'center' }}>
        <Moon daysBelowAverage={reducedUseStreak} size={140} />
        {/* paddingHorizontal (beyond Card's own inset) keeps long centered
            lines clear of the persistent crisis-access button fixed at the
            screen's bottom-right */}
        {reachedTechMilestone ? (
          <Text style={{ fontSize: 13.5, color: palette.text, textAlign: 'center', marginTop: 10, lineHeight: 19, fontWeight: '600', paddingHorizontal: 24 }}>
            {reachedTechMilestone.label}
          </Text>
        ) : rollingAvg == null ? (
          <Text style={{ fontSize: 13.5, color: palette.textMuted, textAlign: 'center', marginTop: 10, lineHeight: 19, paddingHorizontal: 24 }}>
            Log a few more days to see your average, then keep today below it.
          </Text>
        ) : (
          <Text style={{ fontSize: 13.5, color: palette.textMuted, textAlign: 'center', marginTop: 10, lineHeight: 19, paddingHorizontal: 24 }}>
            Stay below your average today to start your streak.
          </Text>
        )}
        {nextTechMilestone && (
          <Mini style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 24 }}>
            Next: {nextTechMilestone.label} {formatMilestoneEta(nextTechMilestone.days, reducedUseStreak)}
          </Mini>
        )}
        <MilestoneCelebrationBanner visible={celebratingMilestone} label={reachedTechMilestone?.label ?? ''} style={{ width: '100%', paddingRight: 44 }} />
        {/* paddingRight clears the persistent crisis-access button fixed at
            the screen's bottom-right */}
        <View style={{ width: '100%', marginTop: 16, gap: 9, paddingRight: 44 }}>
          {TECHNOLOGY_MILESTONES.map((m) => {
            const done = reducedUseStreak >= m.days;
            return (
              <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{
                  width: 18, height: 18, borderRadius: 9, borderWidth: 1.5,
                  borderColor: done ? palette.accent : palette.border,
                  backgroundColor: done ? palette.accent : 'transparent',
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  {done && <Icon name="check-sm" size={10} color="#fff" strokeWidth={2.4} />}
                </View>
                <Text style={{ fontSize: 12.5, color: done ? palette.text : palette.textMuted, flex: 1 }}>{m.label}</Text>
              </View>
            );
          })}
        </View>
        <Mini style={{ marginTop: 12, textAlign: 'center' }}>
          Based on published research on screen use, sleep, and mood (PNAS 2015; American Academy of Ophthalmology; J. Social and Clinical Psychology 2018) — not a body-healing claim, just what these studies found.
        </Mini>
      </Card>

      <Button title="Enter focus mode" variant="dark" icon="lock" onPress={() => setFocusOpen(true)} />

      <SectionLabel>Today's "Touch Grass" mission</SectionLabel>
      <Card>
        <CheckItem label={mission} done={missionDone} onToggle={doMission} />
        <Button title="Log a location check-in" size="sm" onPress={gpsCheckIn} style={{ marginTop: 12 }} />
        {!!gpsStatus && <Mini style={{ marginTop: 8 }}>{gpsStatus}</Mini>}
        <Button title="New mission" variant="ghost" size="sm" icon="dice" onPress={newMission} style={{ marginTop: 12 }} />
      </Card>

      <Modal visible={focusOpen} animationType="fade" statusBarTranslucent>
        <View style={styles.lockOverlay}>
          <Icon name="lock" size={44} color="#fff" strokeWidth={1.6} />
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 24, color: '#fff', marginTop: 12 }}>Focus mode</Text>
          <Text style={{ fontSize: 13, color: 'rgba(255,255,255,.7)', textAlign: 'center', lineHeight: 19, maxWidth: 280, marginTop: 8 }}>
            Put your phone down and come back when you're ready — this screen just holds space for it, so turn on Do Not Disturb yourself if you want notifications silenced too.
          </Text>
          <Button title="End focus mode" size="sm" onPress={() => setFocusOpen(false)} style={{ marginTop: 24, maxWidth: 280 }} />
        </View>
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
  lockOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: '#1A0E14' },
});
