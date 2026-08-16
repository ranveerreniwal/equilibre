// ============================================================================
// app/tobacco.tsx — Tobacco (ORIGINAL.html #s-tobacco). New screen: days
// free, money saved, craving support, trigger locations, a fact card. Local
// tracker only (no backing table yet) via lib/trackers.
// ============================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Platform, StyleSheet, Animated } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, Pill, BigNum, StatBox, BackButton, usePressScale, AnimatedNumber } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors, typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import { useLocalState, getJSON, daysBetween, todayKey } from '../lib/localStore';
import { TOBACCO_KEY, DEFAULT_TOBACCO, TriggerLocation, TOBACCO_LOCATION_LIMIT, TONE_KEY, DEFAULT_TONE } from '../lib/trackers';
import { toneText } from '../lib/tone';
import { moderateText } from '../lib/moderation';
import { pickRelevantWin } from '../lib/pastWins';
import { useCravingSupport, CravingSupportCard } from '../lib/CravingSupport';
import { tobaccoPersonalBestMessage } from '../lib/personalMilestones';
import { Lungs } from '../lib/recovery/Lungs';
import { TOBACCO_MILESTONES, currentTobaccoMilestones } from '../lib/recovery/tobaccoTimeline';
import { useMilestoneCelebration, MilestoneCelebrationBanner } from '../lib/recovery/MilestoneCelebration';
import { useSuccessBurst, SuccessBurst } from '../lib/successBurst';
import { todaysTobaccoFact } from '../lib/tobaccoFacts';
import { ScreenEnter } from '../lib/ScreenEnter';

const MILESTONES = [1, 7, 30, 90, 180, 365];

// Upgrades an older install's plain string[] (from before the map picker
// existed) into the current { name, lat?, lng? } shape. locations replaces
// wholesale on write (lib/localStore's getJSON only merges plain objects,
// not arrays), so old string entries can still show up here unconverted.
function normalizeLocations(locs: unknown[]): TriggerLocation[] {
  return locs.map((l) => (typeof l === 'string' ? { name: l } : (l as TriggerLocation)));
}

export default function TobaccoScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const editCostScale = usePressScale();
  const [tobacco, setTobacco] = useLocalState(TOBACCO_KEY, DEFAULT_TOBACCO);
  const [toneState] = useLocalState(TONE_KEY, DEFAULT_TONE);
  const locations = normalizeLocations(tobacco.locations);

  // The map picker (app/tobacco-location-picker.tsx) writes straight into
  // TOBACCO_KEY itself and navigates back — this screen's own useLocalState
  // instance only loaded once on mount, so re-read on every focus to pick up
  // whatever the picker just saved.
  useFocusEffect(useCallback(() => {
    getJSON(TOBACCO_KEY, DEFAULT_TOBACCO).then(setTobacco);
  }, [setTobacco]));

  const days = tobacco.quitDate ? Math.max(0, daysBetween(new Date(tobacco.quitDate), new Date())) : 0;
  const money = days * tobacco.costPerDay;
  // Lifetime = every past completed streak's days (banked on relapse, see
  // relapse() below) plus the current one — never resets, shown alongside
  // the current streak rather than replacing it. Only rendered once it's
  // genuinely a different, larger number than the current streak (i.e.
  // after at least one relapse) — showing "lifetime: 12 days" right next
  // to "streak: 12 days" for a first-ever streak would just read as a
  // display bug, not reassurance.
  const totalDaysFree = tobacco.lifetimeDaysFree + days;
  const totalMoneySaved = totalDaysFree * tobacco.costPerDay;
  const nextMilestone = MILESTONES.find((m) => m > days) ?? MILESTONES[MILESTONES.length - 1];
  const daysToGo = Math.max(0, nextMilestone - days);
  // A real personal record (first clean week, or beyond their own previous
  // best) — distinct from the generic round-number milestones above.
  const personalBestMessage = tobaccoPersonalBestMessage(days, tobacco.bestStreakDays);
  // Exact elapsed time, not the calendar-floor `days` above — the earliest
  // recovery milestones (20 min, 12h, 48h) need real sub-day precision to
  // ever visibly animate at all.
  const daysSmokeFreeExact = tobacco.quitDate ? Math.max(0, (Date.now() - new Date(tobacco.quitDate).getTime()) / 86400000) : 0;
  const { reached: reachedMilestone, next: nextRecoveryMilestone } = currentTobaccoMilestones(daysSmokeFreeExact);
  const celebratingMilestone = useMilestoneCelebration(reachedMilestone?.id);
  const { burstKey: logBurstKey, fire: fireLogBurst, bounceStyle: logBounceStyle } = useSuccessBurst();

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

  function milestoneLabel(m: number): string {
    if (m < 30) return `${m} day${m === 1 ? '' : 's'}`;
    if (m < 365) return `${Math.round(m / 30)} month${Math.round(m / 30) === 1 ? '' : 's'}`;
    return `${Math.round(m / 365)} year${Math.round(m / 365) === 1 ? '' : 's'}`;
  }

  // days-free stays purely a function of quitDate (needed for the sub-day
  // recovery milestones, 20min/12h/48h — a discrete daily log can't
  // represent those). This just writes a real once-per-day check-in
  // alongside that, so the button and its toast are both honest instead of
  // claiming to "log" something on every tap after the first while doing
  // nothing (audit finding, Aug 2026).
  function logSmokeFreeDay() {
    const today = todayKey();
    if (!tobacco.quitDate) {
      setTobacco((prev) => ({ ...prev, quitDate: new Date().toISOString(), checkIns: { ...prev.checkIns, [today]: true } }));
      fireLogBurst();
      show('Streak started — you\'ve got this', 'success');
      return;
    }
    if (tobacco.checkIns[today]) {
      show(`Already logged today — day ${days} and counting`, 'info');
      return;
    }
    setTobacco((prev) => ({ ...prev, checkIns: { ...prev.checkIns, [today]: true } }));
    fireLogBurst();
    show(`Logged — day ${days}`, 'success');
  }

  function relapse() {
    // Real stakes at the moment of the decision, not a permanent banner —
    // still reassuring in tone, and now honest about what actually happens:
    // the current streak restarts, but the days and money already earned
    // are banked into a lifetime total, not erased. A hard reset to zero is
    // a documented cause of streak abandonment (teen behavior-change app
    // research, Aug 2026) — see lifetimeDaysFree's own comment in
    // lib/trackers.ts.
    const stakes = days > 0
      ? `That's okay — every quit attempt teaches you something. This starts a new streak, but your ${days} day${days === 1 ? '' : 's'} and ₹${money.toLocaleString()} stay counted in your lifetime total.`
      : 'That\'s okay — every quit attempt teaches you something.';
    const resilience = tobacco.relapses > 0
      ? ` You've restarted ${tobacco.relapses} time${tobacco.relapses === 1 ? '' : 's'} before, and made it back here — this one counts too.`
      : '';
    confirm('Had one?', `${stakes}${resilience} Start a new streak?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start new streak',
        style: 'destructive',
        onPress: () => {
          setTobacco((prev) => ({
            ...prev,
            bestStreakDays: Math.max(prev.bestStreakDays, days),
            lifetimeDaysFree: prev.lifetimeDaysFree + days,
            quitDate: new Date().toISOString(),
            relapses: prev.relapses + 1,
            checkIns: {},
          }));
        },
      },
    ]);
  }

  function addLocation() {
    if (locations.length >= TOBACCO_LOCATION_LIMIT) {
      return show(`You've reached the ${TOBACCO_LOCATION_LIMIT}-spot limit — remove one first`, 'error');
    }
    // react-native-maps has no real web renderer (it resolves to a blank
    // placeholder there), so the map picker isn't offered on web at all —
    // go straight to the one option that actually works everywhere.
    if (Platform.OS === 'web') return addLocationManually();
    confirm('Add a trigger location', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Pick on map', onPress: () => router.push('/tobacco-location-picker') },
      { text: 'Type a name', onPress: addLocationManually },
    ]);
  }

  function addLocationManually() {
    prompt('Add a trigger location', undefined, (text) => {
      const name = text?.trim();
      if (!name) return;
      if (moderateText(name).blocked) return show("That name doesn't fit here — try something else.", 'error');
      setTobacco((prev) => {
        const current = normalizeLocations(prev.locations);
        if (current.length >= TOBACCO_LOCATION_LIMIT) {
          show(`You've reached the ${TOBACCO_LOCATION_LIMIT}-spot limit — remove one first`, 'error');
          return prev;
        }
        return { ...prev, locations: [...current, { name }] };
      });
    });
  }

  function tapLocation(loc: TriggerLocation) {
    confirm(loc.name, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Rename', onPress: () => editLocation(loc) },
      { text: 'Remove', style: 'destructive', onPress: () => removeLocation(loc) },
    ]);
  }

  function editLocation(loc: TriggerLocation) {
    prompt('Edit trigger location', undefined, (text) => {
      const name = text?.trim();
      if (!name) return;
      if (moderateText(name).blocked) return show("That name doesn't fit here — try something else.", 'error');
      setTobacco((prev) => ({
        ...prev,
        locations: normalizeLocations(prev.locations).map((l) => (l.name === loc.name ? { ...l, name } : l)),
      }));
    }, 'plain-text', loc.name);
  }

  function removeLocation(loc: TriggerLocation) {
    setTobacco((prev) => ({
      ...prev,
      locations: normalizeLocations(prev.locations).filter((l) => l.name !== loc.name),
    }));
  }

  function editCostPerDay() {
    prompt('Cost per day', 'What you used to spend per day, in ₹ — this is what "money saved" is based on.', (text) => {
      const value = parseFloat(text ?? '');
      if (!Number.isFinite(value) || value < 0) return show('Enter a valid amount', 'error');
      setTobacco((prev) => ({ ...prev, costPerDay: value }));
    }, 'plain-text', String(tobacco.costPerDay), 'number-pad');
  }

  // ---- Beat the craving: 5-minute supportive countdown (lib/CravingSupport.tsx) ----
  const { open: cravingOpen, seconds: cravingSeconds, win: cravingWin, openCraving, close: closeCraving } =
    useCravingSupport('tobacco', () => show('Craving passed — well done', 'success'));

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content (a toast fired
          from something below the fold — the craving timer, trigger
          locations — otherwise renders off-screen above whatever's
          currently visible). Prompt/Confirm are unaffected — both use a
          real <Modal>. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Prompt />
      <Confirm />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <View style={[styles.catLogo, { backgroundColor: colors.catTobacco }]}>
          <Icon name="tobacco" size={19} color="#fff" />
        </View>
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Tobacco</Text>
      </View>

      <Card variant="dark" style={{ alignItems: 'center' }}>
        <Text style={{ color: colors.pink, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase' }}>Smoke-free</Text>
        <View style={{ marginTop: 4 }}>
          <BigNum value={<AnimatedNumber value={days} />} unit="days" color="#fff" />
        </View>
        <Pressable onPress={editCostPerDay} onPressIn={editCostScale.onPressIn} onPressOut={editCostScale.onPressOut} accessibilityRole="button" accessibilityLabel="Edit cost per day">
          <Animated.View style={{ transform: [{ scale: editCostScale.scale }] }}>
            <Mini style={{ color: 'rgba(255,255,255,.6)', marginTop: 4 }}>
              ₹<AnimatedNumber value={money} style={{ color: 'rgba(255,255,255,.6)', fontFamily: typography.mono, fontSize: 11 }} /> saved · lungs recovering · edit ₹{tobacco.costPerDay}/day
            </Mini>
          </Animated.View>
        </Pressable>
        {personalBestMessage && (
          <Text style={{ color: colors.pink, fontWeight: '700', fontSize: 13, marginTop: 10, textAlign: 'center' }}>
            🏆 {personalBestMessage}
          </Text>
        )}
        {tobacco.lifetimeDaysFree > 0 && (
          <Mini style={{ color: 'rgba(255,255,255,.45)', marginTop: 6 }}>
            Lifetime: <AnimatedNumber value={totalDaysFree} style={{ color: 'rgba(255,255,255,.45)', fontFamily: typography.mono, fontSize: 11 }} /> days smoke-free · ₹<AnimatedNumber value={totalMoneySaved} style={{ color: 'rgba(255,255,255,.45)', fontFamily: typography.mono, fontSize: 11 }} /> saved
          </Mini>
        )}
      </Card>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        <StatBox label="Next milestone" value={milestoneLabel(nextMilestone)} sub={`${daysToGo} day${daysToGo === 1 ? '' : 's'} to go`} />
        <StatBox label="Best streak" value={<AnimatedNumber value={Math.max(tobacco.bestStreakDays, days)} formatter={(n) => `${n}d`} />} sub="keep going" />
      </View>

      {!cravingOpen ? (
        <Button title="Beat the craving (5-min)" icon="flame" onPress={openCraving} />
      ) : (
        <CravingSupportCard seconds={cravingSeconds} win={cravingWin} tone={toneState.tone} onDone={closeCraving} />
      )}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <View style={{ flex: 1, position: 'relative' }}>
          <SuccessBurst burstKey={logBurstKey} color={palette.accent} />
          <Animated.View style={logBounceStyle}>
            <Button title="Log smoke-free day" icon="check" variant="ghost" size="sm" fullWidth={false} onPress={logSmokeFreeDay} />
          </Animated.View>
        </View>
        <Button title="Had one" variant="ghost" size="sm" fullWidth={false} onPress={relapse} style={{ flex: 1 }} />
      </View>

      <SectionLabel>Your recovery</SectionLabel>
      <Card style={{ alignItems: 'center' }}>
        <Lungs daysSmokeFree={daysSmokeFreeExact} size={140} />
        {/* paddingHorizontal (beyond Card's own inset) keeps long centered
            lines clear of the persistent crisis-access button fixed at the
            screen's bottom-right */}
        {reachedMilestone ? (
          <Text style={{ fontSize: 13.5, color: palette.text, textAlign: 'center', marginTop: 10, lineHeight: 19, fontWeight: '600', paddingHorizontal: 24 }}>
            {reachedMilestone.label}
          </Text>
        ) : (
          <Text style={{ fontSize: 13.5, color: palette.textMuted, textAlign: 'center', marginTop: 10, lineHeight: 19, paddingHorizontal: 24 }}>
            Your recovery starts the moment you quit.
          </Text>
        )}
        {nextRecoveryMilestone && (
          <Mini style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 24 }}>
            Next: {nextRecoveryMilestone.label} {formatMilestoneEta(nextRecoveryMilestone.days, daysSmokeFreeExact)}
          </Mini>
        )}
        <MilestoneCelebrationBanner visible={celebratingMilestone} label={reachedMilestone?.label ?? ''} style={{ width: '100%', paddingRight: 44 }} />
        {/* paddingRight clears the persistent crisis-access button fixed at
            the screen's bottom-right, same as the text above */}
        <View style={{ width: '100%', marginTop: 16, gap: 9, paddingRight: 44 }}>
          {TOBACCO_MILESTONES.map((m) => {
            const done = daysSmokeFreeExact >= m.days;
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
          Based on published smoking-cessation research (American Cancer Society, CDC, NHS Smokefree).
        </Mini>
      </Card>

      <SectionLabel>Trigger locations</SectionLabel>
      <Card>
        <Mini style={{ marginBottom: 8 }}>You'll get a gentle nudge near these spots</Mini>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {locations.map((loc) => (
            <Pill key={loc.name} label={loc.name} icon="pin" onPress={() => tapLocation(loc)} />
          ))}
          <Pill
            label={locations.length >= TOBACCO_LOCATION_LIMIT ? `Limit reached (${TOBACCO_LOCATION_LIMIT})` : '+ Add'}
            disabled={locations.length >= TOBACCO_LOCATION_LIMIT}
            onPress={addLocation}
          />
        </View>
      </Card>
      <Mini style={{ marginHorizontal: 4, marginBottom: 8 }}>Tip: tap a spot to edit or remove it.</Mini>

      <SectionLabel>Did you know?</SectionLabel>
      <Card>
        <Text style={{ fontSize: 13, lineHeight: 20, color: palette.text }}>{todaysTobaccoFact()}</Text>
      </Card>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  catLogo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
