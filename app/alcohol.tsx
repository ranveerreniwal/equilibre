// ============================================================================
// app/alcohol.tsx — Alcohol (ORIGINAL.html #s-alcohol). New screen:
// money/calories saved, weekly drink-free bar chart, coping tools, fact card,
// emergency support banner. Local tracker via lib/trackers.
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
import { ALCOHOL_KEY, DEFAULT_ALCOHOL, TONE_KEY, DEFAULT_TONE } from '../lib/trackers';
import { currentTimeBand } from '../lib/timeOfDay';
import { pickRelevantWin } from '../lib/pastWins';
import { useCravingSupport, CravingSupportCard } from '../lib/CravingSupport';
import { shouldOfferProactiveSupport } from '../lib/triggerAwareSupport';
import { toneText } from '../lib/tone';
import { Liver } from '../lib/recovery/Liver';
import { ALCOHOL_MILESTONES, currentAlcoholMilestones, currentAlcoholFreeStreak } from '../lib/recovery/alcoholTimeline';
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

export default function AlcoholScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const editAssumptionsScale = usePressScale();
  const supportScale = usePressScale();
  const [alcohol, setAlcohol] = useLocalState(ALCOHOL_KEY, DEFAULT_ALCOHOL);
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);

  const week = last7Days();
  const freeDaysCount = week.filter((d) => alcohol.weekLog[d] === 'free').length;
  const drinkDaysCount = week.filter((d) => alcohol.weekLog[d] === 'drink').length;
  // Same reasoning as vaping.tsx/screen.tsx's charts: an unlogged day still
  // renders a small stub bar, so a week with nothing logged reads as broken
  // data rather than "nothing logged yet."
  const anyLoggedThisWeek = week.some((d) => !!alcohol.weekLog[d]);
  const moneySaved = freeDaysCount * alcohol.costPerDrink;
  const calsAvoided = freeDaysCount * alcohol.calsPerDrink;
  // Lifetime, not just this week — weekLog accumulates every day ever
  // logged (never pruned, only last7Days()'s own read of it is windowed),
  // so this is a real, ever-growing total that's never lost even across a
  // broken streak. Research finding (teen behavior-change app review, Aug
  // 2026): a cumulative total that never resets, shown alongside any
  // current streak, is the documented fix for shame-driven abandonment
  // when a streak breaks — same reasoning as Tobacco's lifetimeDaysFree.
  const lifetimeFreeDays = Object.values(alcohol.weekLog).filter((v) => v === 'free').length;
  const lifetimeMoneySaved = lifetimeFreeDays * alcohol.costPerDrink;
  // Gentle, proactive — only surfaces when today's real weekday has a
  // genuine, well-sampled history of being harder, and only in the
  // afternoon/evening window that history actually points to.
  const proactiveSupport = shouldOfferProactiveSupport(alcohol.weekLog, 'drink');
  // No quitDate field for alcohol (unlike tobacco) — this is a real count of
  // consecutive logged free days, not a fabricated one. See
  // lib/recovery/alcoholTimeline.ts's currentAlcoholFreeStreak.
  const alcoholFreeStreak = currentAlcoholFreeStreak(alcohol.weekLog);
  const { reached: reachedAlcoholMilestone, next: nextAlcoholMilestone } = currentAlcoholMilestones(alcoholFreeStreak);
  const celebratingMilestone = useMilestoneCelebration(reachedAlcoholMilestone?.id);
  const { burstKey: logBurstKey, fire: fireLogBurst, bounceStyle: logBounceStyle } = useSuccessBurst();

  // ---- Beat the craving: 5-minute supportive countdown (lib/CravingSupport.tsx) ----
  // Ported from Tobacco (research review, Aug 2026) — urge surfing isn't
  // substance-specific, and this screen previously only had a static
  // "stay strong" toast under Coping tools, no actual timed exercise.
  const { open: cravingOpen, seconds: cravingSeconds, win: cravingWin, openCraving, close: closeCraving } =
    useCravingSupport('alcohol', () => show('Craving passed — well done', 'success'));

  function formatMilestoneEta(targetDays: number, currentDays: number): string {
    const remaining = targetDays - currentDays;
    if (remaining <= 0) return '';
    const wholeDays = Math.ceil(remaining);
    return `in ${wholeDays} day${wholeDays === 1 ? '' : 's'}`;
  }

  function markToday(outcome: 'free' | 'drink') {
    const key = todayKey();
    setAlcohol((prev) => ({ ...prev, weekLog: { ...prev.weekLog, [key]: outcome } }));
    // Only the affirming outcome gets the success burst — logging a drink
    // is real and honest, but it's not something to celebrate with a
    // bounce+ring, same reasoning confirmLogDrink's own copy already uses.
    if (outcome === 'free') fireLogBurst();
    show(outcome === 'free' ? 'Logged drink-free day' : 'Logged — thanks for being honest', 'success');
  }

  function editAssumptions() {
    prompt('Cost per drink (₹)', 'What "saved" is based on.', (text) => {
      const value = parseFloat(text ?? '');
      if (!Number.isFinite(value) || value < 0) return show('Enter a valid amount', 'error');
      setAlcohol((prev) => ({ ...prev, costPerDrink: value }));
      prompt('Calories per drink', 'What "cals avoided" is based on.', (calsText) => {
        const cals = parseFloat(calsText ?? '');
        if (!Number.isFinite(cals) || cals < 0) return show('Enter a valid amount', 'error');
        setAlcohol((prev) => ({ ...prev, calsPerDrink: cals }));
      }, 'plain-text', String(alcohol.calsPerDrink), 'number-pad');
    }, 'plain-text', String(alcohol.costPerDrink), 'number-pad');
  }

  // Real stakes at the moment of the decision — matches Tobacco's existing
  // "Had one?" confirmation pattern, which Log a drink didn't have at all.
  function confirmLogDrink() {
    confirm(
      'Log a drink?',
      `That's ₹${alcohol.costPerDrink} and ~${alcohol.calsPerDrink} cal, and puts you at ${drinkDaysCount + 1} drink day${drinkDaysCount + 1 === 1 ? '' : 's'} this week (goal: ≤3 to hit 4 free days). Log it anyway?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log it', style: 'destructive', onPress: () => markToday('drink') },
      ],
    );
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute', which positions relative to
          the nearest view in the tree — inside the ScrollView below, that
          was its scrolling CONTENT, not the actual screen. Coping tools
          sits well below the fold (stats, chart, buttons, the recovery
          card all come first), so tapping "Quick distraction" or
          "Motivation" fired the toast correctly, but it rendered up near
          the top of the scrolled-away content, off-screen above whatever
          the user could actually see — indistinguishable from doing
          nothing. Rendered here, as a sibling of the ScrollView instead of
          inside it, it's fixed to the real viewport regardless of scroll
          position. Prompt/Confirm don't have this problem — both use a
          real <Modal>, which already escapes the normal view tree. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Prompt />
      <Confirm />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <View style={[styles.catLogo, { backgroundColor: colors.catAlcohol }]}>
          <Icon name="alcohol" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Alcohol</Text>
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
        <StatBox label="Cals avoided" value={<AnimatedNumber value={calsAvoided} />} />
      </View>
      <Pressable onPress={editAssumptions} onPressIn={editAssumptionsScale.onPressIn} onPressOut={editAssumptionsScale.onPressOut} accessibilityRole="button" accessibilityLabel="Edit cost and calories per drink">
        <Animated.View style={{ transform: [{ scale: editAssumptionsScale.scale }] }}>
          <Mini style={{ textAlign: 'center', marginBottom: lifetimeFreeDays > freeDaysCount ? 4 : 14 }}>
            Based on ₹{alcohol.costPerDrink}/drink, {alcohol.calsPerDrink} cal/drink — tap to edit
          </Mini>
        </Animated.View>
      </Pressable>
      {lifetimeFreeDays > freeDaysCount && (
        <Mini style={{ textAlign: 'center', marginBottom: 14 }}>
          Lifetime: <AnimatedNumber value={lifetimeFreeDays} /> drink-free days · ₹<AnimatedNumber value={lifetimeMoneySaved} /> saved
        </Mini>
      )}

      <Card>
        <Mini style={{ marginBottom: 10 }}>
          This week · goal 4 drink-free days{drinkDaysCount > 0 ? ` · ${drinkDaysCount} logged` : ''}
        </Mini>
        {!anyLoggedThisWeek && (
          <Mini style={{ textAlign: 'center', marginBottom: 8 }}>Nothing logged yet this week — mark today above to get started.</Mini>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 110, opacity: anyLoggedThisWeek ? 1 : 0.4 }}>
          {week.map((d, i) => {
            const outcome = alcohol.weekLog[d];
            const height = outcome === 'free' ? 70 : outcome === 'drink' ? 30 : 12;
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
          <Text style={{ color: palette.accent }}>■</Text> drink-free · <Text style={{ color: palette.surfaceAlt }}>■</Text> logged
        </Mini>
      </Card>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        <View style={{ flex: 1, position: 'relative' }}>
          <SuccessBurst burstKey={logBurstKey} color={palette.accent} />
          <Animated.View style={logBounceStyle}>
            <Button title="Drink-free today" icon="check" size="sm" fullWidth={false} onPress={() => markToday('free')} />
          </Animated.View>
        </View>
        <Button title="Log a drink" variant="ghost" size="sm" fullWidth={false} onPress={confirmLogDrink} style={{ flex: 1 }} />
      </View>

      {!cravingOpen ? (
        <Button title="Beat the craving (5-min)" icon="flame" onPress={openCraving} />
      ) : (
        <CravingSupportCard seconds={cravingSeconds} win={cravingWin} tone={toneState.tone} onDone={closeCraving} />
      )}

      <SectionLabel>Your recovery</SectionLabel>
      <Card style={{ alignItems: 'center' }}>
        <Liver daysAlcoholFree={alcoholFreeStreak} size={140} />
        {/* paddingHorizontal (beyond Card's own inset) keeps long centered
            lines clear of the persistent crisis-access button fixed at the
            screen's bottom-right */}
        {reachedAlcoholMilestone ? (
          <Text style={{ fontSize: 13.5, color: palette.text, textAlign: 'center', marginTop: 10, lineHeight: 19, fontWeight: '600', paddingHorizontal: 24 }}>
            {reachedAlcoholMilestone.label}
          </Text>
        ) : (
          <Text style={{ fontSize: 13.5, color: palette.textMuted, textAlign: 'center', marginTop: 10, lineHeight: 19, paddingHorizontal: 24 }}>
            Log a drink-free day to start your recovery streak.
          </Text>
        )}
        {nextAlcoholMilestone && (
          <Mini style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 24 }}>
            Next: {nextAlcoholMilestone.label} {formatMilestoneEta(nextAlcoholMilestone.days, alcoholFreeStreak)}
          </Mini>
        )}
        <MilestoneCelebrationBanner visible={celebratingMilestone} label={reachedAlcoholMilestone?.label ?? ''} style={{ width: '100%', paddingRight: 44 }} />
        {/* paddingRight clears the persistent crisis-access button fixed at
            the screen's bottom-right */}
        <View style={{ width: '100%', marginTop: 16, gap: 9, paddingRight: 44 }}>
          {ALCOHOL_MILESTONES.map((m) => {
            const done = alcoholFreeStreak >= m.days;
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
          Based on NIAAA guidance and Mehta et al., BMJ Open 2018 (short-term alcohol abstinence study).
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
              const win = await pickRelevantWin('alcohol');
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
          A single night of heavy drinking can disrupt sleep for up to <Text style={{ fontWeight: '700' }}>3 days</Text>. Cutting back sharpens focus and mood fast.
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
