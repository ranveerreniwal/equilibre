// ============================================================================
// app/vaping.tsx — Vaping. Not in ORIGINAL.html (which folds vaping into the
// Tobacco category) — a deliberate addition beyond the original design,
// structured like app/alcohol.tsx: a real weekly free/vape log, money saved,
// coping tools, fact card, support banner. Local tracker via lib/trackers.
//
// Recovery visualization reuses Lungs (nicotine/lung-related, same as
// Tobacco) but with vaping's OWN milestone set (lib/recovery/vapingTimeline)
// and the 'vaping' variant, which skips the tar-speckle animation — vaping
// doesn't involve combustion, so that visual doesn't have a real equivalent
// here. See vapingTimeline.ts's header for why its milestones are fewer and
// differently sourced than Tobacco's, not just copied over.
// ============================================================================

import React from 'react';
import { View, ScrollView, Pressable, StyleSheet, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, Pill, StatBox, BackButton, usePressScale, AnimatedNumber } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors, typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import { useLocalState, todayKey } from '../lib/localStore';
import { VAPE_KEY, DEFAULT_VAPE, TONE_KEY, DEFAULT_TONE } from '../lib/trackers';
import { currentTimeBand } from '../lib/timeOfDay';
import { pickRelevantWin } from '../lib/pastWins';
import { useCravingSupport, CravingSupportCard } from '../lib/CravingSupport';
import { shouldOfferProactiveSupport } from '../lib/triggerAwareSupport';
import { toneText } from '../lib/tone';
import { Lungs } from '../lib/recovery/Lungs';
import { VAPING_MILESTONES, currentVapingMilestones } from '../lib/recovery/vapingTimeline';
import { useMilestoneCelebration, MilestoneCelebrationBanner } from '../lib/recovery/MilestoneCelebration';
import { useSuccessBurst, SuccessBurst } from '../lib/successBurst';
import { ScreenEnter } from '../lib/ScreenEnter';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function last7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

// A real count of consecutive logged vape-free days ending today (or
// yesterday, so a day not yet logged doesn't zero out an ongoing streak) —
// same "real log, not a fabricated streak" discipline as
// currentAlcoholFreeStreak, adapted to vape's weekLog shape.
function currentVapeFreeStreak(weekLog: Record<string, 'free' | 'vape'>): number {
  let streak = 0;
  const cursor = new Date();
  const todayOutcome = weekLog[todayKey()];
  if (todayOutcome === 'vape') return 0;
  if (!todayOutcome) cursor.setDate(cursor.getDate() - 1);
  for (;;) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    const outcome = weekLog[key];
    if (outcome !== 'free') break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export default function VapingScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const editAssumptionsScale = usePressScale();
  const supportScale = usePressScale();
  const [vape, setVape] = useLocalState(VAPE_KEY, DEFAULT_VAPE);
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);

  const week = last7Days();
  const freeDaysCount = week.filter((d) => vape.weekLog[d] === 'free').length;
  const vapeDaysCount = week.filter((d) => vape.weekLog[d] === 'vape').length;
  // Every unlogged day renders a small non-zero stub bar (so the chart isn't
  // a flat invisible line) — but a week with NO real entries at all then
  // reads as a wall of tiny stubs with no explanation, which looks like
  // broken/failed-to-load data rather than "nothing logged yet."
  const anyLoggedThisWeek = week.some((d) => !!vape.weekLog[d]);
  const moneySaved = freeDaysCount * vape.costPerPod;
  const puffsAvoided = freeDaysCount * vape.puffsPerPod;
  // Lifetime, not just this week — same reasoning as Alcohol's
  // lifetimeFreeDays: weekLog accumulates every day ever logged, so this
  // never resets even across a broken streak.
  const lifetimeFreeDays = Object.values(vape.weekLog).filter((v) => v === 'free').length;
  const lifetimeMoneySaved = lifetimeFreeDays * vape.costPerPod;
  const vapeFreeStreak = currentVapeFreeStreak(vape.weekLog);
  const { reached: reachedMilestone, next: nextMilestone } = currentVapingMilestones(vapeFreeStreak);
  const celebratingMilestone = useMilestoneCelebration(reachedMilestone?.id);
  const { burstKey: logBurstKey, fire: fireLogBurst, bounceStyle: logBounceStyle } = useSuccessBurst();
  // Gentle, proactive — mirrors app/alcohol.tsx's usage exactly (research
  // review, Aug 2026): only surfaces when today's real weekday has a
  // genuine, well-sampled history of being harder, and only in the
  // afternoon/evening window that history actually points to.
  const proactiveSupport = shouldOfferProactiveSupport(vape.weekLog, 'vape');

  // ---- Beat the craving: 5-minute supportive countdown (lib/CravingSupport.tsx) ----
  // Ported from Tobacco (research review, Aug 2026) — same rationale as
  // Alcohol's copy of this: urge surfing isn't substance-specific, and this
  // screen previously only had a static "stay strong" toast under Coping
  // tools, no actual timed exercise.
  const { open: cravingOpen, seconds: cravingSeconds, win: cravingWin, openCraving, close: closeCraving } =
    useCravingSupport('vaping', () => show('Craving passed — well done', 'success'));

  function formatMilestoneEta(targetDays: number, currentDays: number): string {
    const remaining = targetDays - currentDays;
    if (remaining <= 0) return '';
    if (remaining < 1) {
      const hours = Math.max(1, Math.ceil(remaining * 24));
      return `in ${hours} hour${hours === 1 ? '' : 's'}`;
    }
    const wholeDays = Math.ceil(remaining);
    return `in ${wholeDays} day${wholeDays === 1 ? '' : 's'}`;
  }

  function markToday(outcome: 'free' | 'vape') {
    const key = todayKey();
    setVape((prev) => ({ ...prev, weekLog: { ...prev.weekLog, [key]: outcome } }));
    if (outcome === 'free') fireLogBurst();
    show(outcome === 'free' ? 'Logged vape-free day' : 'Logged — thanks for being honest', 'success');
  }

  function editAssumptions() {
    prompt('Cost per pod (₹)', 'What "saved" is based on.', (text) => {
      const value = parseFloat(text ?? '');
      if (!Number.isFinite(value) || value < 0) return show('Enter a valid amount', 'error');
      setVape((prev) => ({ ...prev, costPerPod: value }));
      prompt('Puffs per pod', 'What "puffs avoided" is based on.', (puffsText) => {
        const puffs = parseFloat(puffsText ?? '');
        if (!Number.isFinite(puffs) || puffs < 0) return show('Enter a valid amount', 'error');
        setVape((prev) => ({ ...prev, puffsPerPod: puffs }));
      }, 'plain-text', String(vape.puffsPerPod), 'number-pad');
    }, 'plain-text', String(vape.costPerPod), 'number-pad');
  }

  // Real stakes at the moment of the decision — same pattern as Alcohol's
  // "Log a drink?" and Tobacco's "Had one?" confirmations.
  function confirmLogVape() {
    confirm(
      'Log a vape?',
      `That's ₹${vape.costPerPod > 0 ? Math.round(vape.costPerPod / Math.max(1, vape.puffsPerPod)) : 0}-ish and resets your vape-free streak${vapeFreeStreak > 0 ? ` (currently ${vapeFreeStreak} day${vapeFreeStreak === 1 ? '' : 's'})` : ''}. Log it anyway?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log it', style: 'destructive', onPress: () => markToday('vape') },
      ],
    );
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Same fix as app/alcohol.tsx: Feedback uses position:'absolute',
          which needs to be positioned relative to the actual screen, not
          the ScrollView's own scrolling content — rendered as a sibling of
          the ScrollView here instead of inside it. See alcohol.tsx's
          comment for the full explanation (a toast fired from something
          below the fold otherwise renders off-screen, above whatever's
          currently visible). Prompt/Confirm are unaffected — both use a
          real <Modal>, which already escapes the normal view tree. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Prompt />
      <Confirm />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <View style={[styles.catLogo, { backgroundColor: colors.catVaping }]}>
          <Icon name="vape" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Vaping</Text>
      </View>

      {proactiveSupport && (
        <Card variant="tint" style={{ borderColor: palette.accent, marginBottom: 14 }}>
          <Text style={{ color: palette.text, fontSize: 13.5, lineHeight: 19 }}>
            {proactiveSupport.label} evenings have been harder before — your coping tools are right here if you want them.
          </Text>
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 6 }}>
        <StatBox label="Saved" value={<AnimatedNumber value={moneySaved} formatter={(n) => `₹${n.toLocaleString()}`} />} />
        <StatBox label="Puffs avoided" value={<AnimatedNumber value={puffsAvoided} />} />
      </View>
      <Pressable onPress={editAssumptions} onPressIn={editAssumptionsScale.onPressIn} onPressOut={editAssumptionsScale.onPressOut} accessibilityRole="button" accessibilityLabel="Edit cost and puffs per pod">
        <Animated.View style={{ transform: [{ scale: editAssumptionsScale.scale }] }}>
          <Mini style={{ textAlign: 'center', marginBottom: lifetimeFreeDays > freeDaysCount ? 4 : 14 }}>
            Based on ₹{vape.costPerPod}/pod, {vape.puffsPerPod} puffs/pod — tap to edit
          </Mini>
        </Animated.View>
      </Pressable>
      {lifetimeFreeDays > freeDaysCount && (
        <Mini style={{ textAlign: 'center', marginBottom: 14 }}>
          Lifetime: <AnimatedNumber value={lifetimeFreeDays} /> vape-free days · ₹<AnimatedNumber value={lifetimeMoneySaved} /> saved
        </Mini>
      )}

      <Card>
        <Mini style={{ marginBottom: 10 }}>
          This week · goal 7 vape-free days{vapeDaysCount > 0 ? ` · ${vapeDaysCount} logged` : ''}
        </Mini>
        {!anyLoggedThisWeek && (
          <Mini style={{ textAlign: 'center', marginBottom: 8 }}>Nothing logged yet this week — mark today above to get started.</Mini>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 110, opacity: anyLoggedThisWeek ? 1 : 0.4 }}>
          {week.map((d, i) => {
            const outcome = vape.weekLog[d];
            const height = outcome === 'free' ? 70 : outcome === 'vape' ? 30 : 12;
            return (
              <View key={d} style={{ flex: 1, alignItems: 'center' }}>
                <View style={{ width: '100%', height: '100%', justifyContent: 'flex-end' }}>
                  <View
                    style={{
                      height: `${height}%`,
                      backgroundColor: outcome === 'free' ? palette.accent : palette.surfaceAlt,
                      borderRadius: 6,
                    }}
                  />
                </View>
                <Mini style={{ marginTop: 6 }}>{DAY_LETTERS[i]}</Mini>
              </View>
            );
          })}
        </View>
        <Mini style={{ textAlign: 'center', marginTop: 8 }}>
          <Text style={{ color: palette.accent }}>■</Text> vape-free · <Text style={{ color: palette.surfaceAlt }}>■</Text> logged
        </Mini>
      </Card>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        <View style={{ flex: 1, position: 'relative' }}>
          <SuccessBurst burstKey={logBurstKey} color={palette.accent} />
          <Animated.View style={logBounceStyle}>
            <Button title="Vape-free today" icon="check" size="sm" fullWidth={false} onPress={() => markToday('free')} />
          </Animated.View>
        </View>
        <Button title="Log a vape" variant="ghost" size="sm" fullWidth={false} onPress={confirmLogVape} style={{ flex: 1 }} />
      </View>

      {!cravingOpen ? (
        <Button title="Beat the craving (5-min)" icon="flame" onPress={openCraving} />
      ) : (
        <CravingSupportCard seconds={cravingSeconds} win={cravingWin} tone={toneState.tone} onDone={closeCraving} />
      )}

      <SectionLabel>Your recovery</SectionLabel>
      <Card style={{ alignItems: 'center' }}>
        <Lungs daysSmokeFree={vapeFreeStreak} size={140} variant="vaping" />
        {/* paddingHorizontal (beyond Card's own inset) keeps long centered
            lines clear of the persistent crisis-access button fixed at the
            screen's bottom-right */}
        {reachedMilestone ? (
          <Text style={{ fontSize: 13.5, color: palette.text, textAlign: 'center', marginTop: 10, lineHeight: 19, fontWeight: '600', paddingHorizontal: 24 }}>
            {reachedMilestone.label}
          </Text>
        ) : (
          <Text style={{ fontSize: 13.5, color: palette.textMuted, textAlign: 'center', marginTop: 10, lineHeight: 19, paddingHorizontal: 24 }}>
            Log a vape-free day to start your recovery streak.
          </Text>
        )}
        {nextMilestone && (
          <Mini style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 24 }}>
            Next: {nextMilestone.label} {formatMilestoneEta(nextMilestone.days, vapeFreeStreak)}
          </Mini>
        )}
        <MilestoneCelebrationBanner visible={celebratingMilestone} label={reachedMilestone?.label ?? ''} style={{ width: '100%', paddingRight: 44 }} />
        {/* paddingRight clears the persistent crisis-access button fixed at
            the screen's bottom-right */}
        <View style={{ width: '100%', marginTop: 16, gap: 9, paddingRight: 44 }}>
          {VAPING_MILESTONES.map((m) => {
            const done = vapeFreeStreak >= m.days;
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
          Based on Truth Initiative and Cleveland Clinic nicotine-withdrawal guidance.
        </Mini>
      </Card>

      <SectionLabel>Coping tools</SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Pill label="Breathe" icon="breathe" onPress={() => router.push('/tabs/mind')} />
          <Pill label="Quick distraction" icon="walk" onPress={() => show(currentTimeBand() === 'lateNight' ? 'Try 10 slow breaths, or tidy one small space' : 'Try a 5-min walk', 'info')} />
          <Pill
            label="Motivation"
            icon="heart"
            onPress={async () => {
              // A real logged win beats a generic line — falls back to it
              // when the user has no wins yet (cold start, not fabricated).
              const win = await pickRelevantWin('vaping');
              const fallback = toneText(toneState.tone, {
                gentle: 'You are stronger than the urge',
                direct: 'You decide what happens next. Not the urge.',
              });
              show(win ? `You've done this before: "${win.text}"` : fallback, 'info');
            }}
          />
        </View>
      </Card>

      <SectionLabel>Did you know?</SectionLabel>
      <Card>
        <Text style={{ fontSize: 13, lineHeight: 20, color: palette.text }}>
          Nicotine withdrawal usually peaks around <Text style={{ fontWeight: '700' }}>day 2-3</Text> after your last vape, then eases over the following weeks — the hardest part doesn't last.
        </Text>
      </Card>

      <Pressable
        onPress={() => router.push('/support')}
        onPressIn={supportScale.onPressIn}
        onPressOut={supportScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Struggling right now? Tap to reach a trusted contact or support line."
      >
        <Animated.View
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.surfaceAlt,
            borderWidth: 1, borderColor: palette.border, borderRadius: 16, padding: 14,
            transform: [{ scale: supportScale.scale }],
          }}
        >
          <Icon name="chat" size={20} color={palette.danger} strokeWidth={1.7} />
          <Text style={{ flex: 1, fontSize: 12.5, color: palette.danger, fontWeight: '600', lineHeight: 18 }}>
            Struggling right now? Tap to reach a trusted contact or support line.
          </Text>
        </Animated.View>
      </Pressable>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
