// ============================================================================
// app/onboarding.tsx — the first-run flow. Steps 0, 2, 3, and 6 are from
// ORIGINAL.html's #ob; steps 4-5 are personalisation Tier 2.4; step 1 (the
// feature tour) is content-shared with app/tour.tsx via lib/featureTour.ts so
// a user can revisit it later from Settings.
// ----------------------------------------------------------------------------
// Runs once after signup, before Home: intro -> feature tour -> name ->
// focus-area picker -> why-now -> what's-helped-before -> "plan ready". Saves
// display_name + focus_areas to the profile (server); the two personalisation
// answers save locally only (lib/trackers.ts's ONBOARDING_CONTEXT_KEY) and
// seed an initial Tone default. app/_layout routes here whenever a signed-in
// user's focus_areas is still null.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable, TextInput, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button, BackButton, usePressScale } from '../lib/ui';
import { Icon, IconName } from '../lib/icons';
import { Logo } from '../lib/Logo';
import { colors, typography } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { useFeedback } from '../lib/useFeedback';
import { useMarkOnboardingDone } from './_layout';
import { getJSON, setJSON, removeJSON, sanitizeName } from '../lib/localStore';
import { AREAS, DEFAULT_SELECTED, AreaOption } from '../lib/focusAreas';
import { TOUR_FEATURES } from '../lib/featureTour';
import { logMood, generateChallenges } from '../lib/actions';
import { MOODS, MOOD_SCORES } from './tabs/mind';
import { CHALLENGE_POOL } from './tabs/index';
import { currentTimeBand } from '../lib/timeOfDay';
import { requestNotifPermission, setNotifsEnabled } from '../lib/notifications';
import { track } from '../lib/analytics';
import { ScreenEnter } from '../lib/ScreenEnter';
import {
  ONBOARDING_CONTEXT_KEY, OnboardingMotivation, OnboardingPastHelp,
  ONBOARDING_DRAFT_KEY, OnboardingDraft,
  TONE_KEY, Tone,
} from '../lib/trackers';

// Two new questions (not in ORIGINAL.html — see personalisation Tier 2.4):
// why the user is here, and what's helped before. Both feed
// lib/adaptiveDifficulty.ts's cold-start Gentle bias and set the initial
// Tone default (lib/trackers.ts's TONE_KEY) — see finish() below.
const MOTIVATION_OPTIONS: { key: OnboardingMotivation; label: string }[] = [
  { key: 'self', label: 'I decided this on my own' },
  { key: 'trusted_person', label: 'Someone I trust encouraged me' },
  { key: 'wake_up_call', label: 'Something happened that was a wake-up call' },
  { key: 'trying_again', label: "I've tried before and want to keep going" },
];
const PAST_HELP_OPTIONS: { key: OnboardingPastHelp; label: string }[] = [
  { key: 'checkins', label: 'Having someone to check in with' },
  { key: 'tracking', label: 'Tracking progress or streaks' },
  { key: 'reminders', label: 'Reminders or routine' },
  { key: 'rewards', label: 'Rewards for sticking with it' },
  { key: 'fresh_start', label: "Nothing's really worked yet — starting fresh" },
];
// Externally-prompted answers get the warmer default; self-directed ones get
// the slightly more direct default. Either way it's just a starting point —
// the user can change it explicitly any time in Profile (Tier 2.5).
function toneFromMotivation(motivation: OnboardingMotivation | null): Tone {
  return motivation === 'self' || motivation === 'trying_again' ? 'direct' : 'gentle';
}

export default function Onboarding() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const markOnboardingDone = useMarkOnboardingDone();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>(DEFAULT_SELECTED);
  const [motivation, setMotivation] = useState<OnboardingMotivation | null>(null);
  const [pastHelp, setPastHelp] = useState<OnboardingPastHelp[]>([]);
  const [saving, setSaving] = useState(false);
  // Tier 2.x "payoff moment" (beta feedback: onboarding was all input, no
  // reward until Home) — an optional one-tap mood log on the final "plan is
  // ready" step, so real XP/Petals land before the user ever sees the app.
  const [selectedMood, setSelectedMood] = useState(-1);
  // Separate from Profile's own reminders toggle — this just primes the OS
  // permission dialog at signup, while people are already saying yes to
  // things, instead of leaving it undiscovered in Settings.
  const [notifsJustEnabled, setNotifsJustEnabled] = useState(false);
  const STEP_COUNT = 8;
  // Restores an in-progress draft (if the app was killed mid-onboarding)
  // before the persist effect below starts writing — without this guard,
  // the persist effect's first run (with fresh useState defaults) would
  // fire before the restore finished loading and overwrite the real draft
  // with step 0 / blank answers.
  const [draftLoaded, setDraftLoaded] = useState(false);

  useEffect(() => {
    getJSON<OnboardingDraft | null>(ONBOARDING_DRAFT_KEY, null).then((draft) => {
      if (draft) {
        setStep(draft.step);
        setName(draft.name);
        setSelected(draft.selected);
        setMotivation(draft.motivation);
        setPastHelp(draft.pastHelp);
        setSelectedMood(draft.selectedMood);
      }
      setDraftLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!draftLoaded) return;
    setJSON(ONBOARDING_DRAFT_KEY, { step, name, selected, motivation, pastHelp, selectedMood });
  }, [draftLoaded, step, name, selected, motivation, pastHelp, selectedMood]);

  useEffect(() => { track('onboarding_step_viewed', { step }); }, [step]);

  function toggleArea(key: string) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function togglePastHelp(key: OnboardingPastHelp) {
    setPastHelp((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function pickMood(i: number) {
    const res = await logMood(MOOD_SCORES[i]);
    if (!res.ok) return;
    setSelectedMood(i);
  }

  async function enableNotifsInline() {
    const granted = await requestNotifPermission();
    if (!granted) {
      show('Enable notifications for Équilibre in iOS Settings first', 'error');
      track('notification_permission_result', { granted: false });
      return;
    }
    await setNotifsEnabled(true);
    setNotifsJustEnabled(true);
    track('notification_permission_result', { granted: true });
  }

  // Beta feedback: a new user's first Pets-tab visit was a completely empty
  // room (zero eggs, zero pets, cheapest egg not yet affordable) — hiding
  // the hatch-reveal/rarity/Neon system, the most distinctive thing in the
  // app, exactly when it could have been a first-session "wow" moment.
  // grant_starter_egg() (migration 0061) is idempotent server-side, so this
  // is safe to call even if finish() somehow ran twice.
  async function grantStarterEggBestEffort() {
    const { error } = await supabase.rpc('grant_starter_egg');
    if (!error) track('starter_egg_granted');
  }

  // Beta feedback: "Today's challenges" started completely empty until a
  // user discovered and tapped Generate/+Add manually — nothing to do on
  // day 1. Draws from the exact same pool/logic Home's own manual "Generate"
  // button uses (app/tabs/index.tsx's generateAIChallenges), just triggered
  // once automatically here instead of waiting for a tap. Best-effort: a
  // failure must never block finishing onboarding.
  async function seedDayOneChallenges() {
    const timeBand = currentTimeBand();
    const pool = selected
      .flatMap((a) => CHALLENGE_POOL[a]?.standard ?? [])
      .filter((item) => !(timeBand === 'lateNight' && item.avoidLateNight))
      .map((item) => item.text);
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    if (shuffled.length) await generateChallenges(shuffled);
  }

  async function finish() {
    setSaving(true);
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) { setSaving(false); return; }
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: sanitizeName(name) || 'Friend', focus_areas: selected })
      .eq('id', uid);
    setSaving(false);
    if (error) return show(error.message, 'error');
    // Local-only, both read by lib/adaptiveDifficulty.ts and used here to
    // seed the initial Tone default — never blocks finishing onboarding.
    await setJSON(ONBOARDING_CONTEXT_KEY, { motivation, pastHelp });
    await setJSON(TONE_KEY, { tone: toneFromMotivation(motivation) });
    try { await seedDayOneChallenges(); } catch { /* best-effort, see above */ }
    try { await grantStarterEggBestEffort(); } catch { /* best-effort, see above */ }
    track('onboarding_completed', { focusAreas: selected as any });
    await removeJSON(ONBOARDING_DRAFT_KEY);
    markOnboardingDone();
    router.replace('/tabs');
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <View style={styles.wrap}>
      <Feedback />
      <View style={styles.logoRow}>
        <Logo size={26} />
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: palette.text }}>Équilibre</Text>
        {/* Every other multi-step flow in the app (including the very next
            screen a new user hits, app/auth/signup.tsx) has a real way back.
            Onboarding's 6 steps only ever had forward buttons — the step
            dots below are decorative, not tappable — so a user who wanted
            to revisit an earlier answer (e.g. focus areas after answering
            "why now") was stuck. Step 0 has nothing to go back to (going
            back would mean undoing the signup that got them here), so this
            only appears from step 1 on. */}
        {step > 0 && (
          <View style={{ marginLeft: 'auto' }}>
            <BackButton onPress={() => setStep((s) => s - 1)} />
          </View>
        )}
      </View>

      {/* Some steps (the feature tour, the focus-area list) have more content
          than fits on a short device — without a scroll container that
          content silently overflowed past the Continue button and step dots
          below, leaving no way to advance (confirmed via accessibility-tree
          inspection: neither was reachable on-screen). flexGrow:1 on the
          content container keeps short steps' existing centered look
          (stepBody's own flex:1/justifyContent still applies) while letting
          tall ones scroll instead of overflowing. */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
      {step === 0 && (
        <View style={styles.stepBody}>
          <View>
            <Text style={{ fontFamily: typography.serifMedium, fontSize: 32, color: palette.text, lineHeight: 38 }}>
              One app.{'\n'}Five challenges.{'\n'}One balance.
            </Text>
            <Text style={{ fontSize: 15, color: palette.textMuted, lineHeight: 22, marginTop: 14 }}>
              A private, judgment-free companion for the five pressures that hit at once — tobacco, alcohol, emotional wellbeing and psychological health, academics, and screen time.
            </Text>
          </View>
        </View>
      )}

      {step === 1 && (
        <View style={[styles.stepBody, { justifyContent: 'flex-start', paddingTop: 12 }]}>
          <Text style={{ fontFamily: typography.serifMedium, fontSize: 26, color: palette.text }}>Here's what's inside</Text>
          <Text style={{ fontSize: 14, color: palette.textMuted, marginTop: 6, marginBottom: 18 }}>
            A quick look at where everything lives — find this again any time from Settings.
          </Text>
          <View style={{ gap: 12 }}>
            {TOUR_FEATURES.map((f) => (
              <View
                key={f.key}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 14,
                  backgroundColor: palette.surface, borderWidth: 1.5, borderColor: palette.border,
                  borderRadius: 16, padding: 16,
                }}
              >
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={f.icon} size={19} color={palette.accentInk} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text }}>{f.title}</Text>
                  <Text style={{ fontSize: 12.5, color: palette.textMuted, marginTop: 2 }}>{f.desc}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {step === 2 && (
        <View style={styles.stepBody}>
          <View style={{ width: '100%' }}>
            <Text style={{ fontFamily: typography.serifMedium, fontSize: 28, color: palette.text }}>What should we call you?</Text>
            <Text style={{ fontSize: 14, color: palette.textMuted, marginTop: 6 }}>This stays on your device. No real names needed.</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor={palette.textMuted}
              maxLength={16}
              autoCapitalize="words"
              autoFocus
              returnKeyType="next"
              onSubmitEditing={() => { if (name.trim()) setStep((s) => s + 1); }}
              style={{
                marginTop: 20, borderWidth: 1.5, borderColor: palette.border, borderRadius: 16,
                padding: 16, fontSize: 18, fontFamily: typography.serif, color: palette.text, textAlign: 'center',
              }}
            />
          </View>
        </View>
      )}

      {step === 3 && (
        <View style={[styles.stepBody, { justifyContent: 'flex-start', paddingTop: 12 }]}>
          <Text style={{ fontFamily: typography.serifMedium, fontSize: 26, color: palette.text }}>Lifestyle check-in</Text>
          <Text style={{ fontSize: 14, color: palette.textMuted, marginTop: 6, marginBottom: 18 }}>
            Which areas do you want support with? Choose any — you can change this later.
          </Text>
          <View style={{ gap: 12 }}>
            {AREAS.map((a) => (
              <AreaRow key={a.key} area={a} selected={selected.includes(a.key)} onToggle={() => toggleArea(a.key)} />
            ))}
          </View>
        </View>
      )}

      {step === 4 && (
        <View style={[styles.stepBody, { justifyContent: 'flex-start', paddingTop: 12 }]}>
          <Text style={{ fontFamily: typography.serifMedium, fontSize: 26, color: palette.text }}>What's making you want to work on this now?</Text>
          <Text style={{ fontSize: 14, color: palette.textMuted, marginTop: 6, marginBottom: 18 }}>
            There's no wrong answer — this just helps us meet you where you are.
          </Text>
          <View style={{ gap: 12 }}>
            {MOTIVATION_OPTIONS.map((o) => (
              <RadioOptionRow key={o.key} label={o.label} selected={motivation === o.key} onPress={() => setMotivation(o.key)} />
            ))}
          </View>
        </View>
      )}

      {step === 5 && (
        <View style={[styles.stepBody, { justifyContent: 'flex-start', paddingTop: 12 }]}>
          <Text style={{ fontFamily: typography.serifMedium, fontSize: 26, color: palette.text }}>What's helped you before, if anything?</Text>
          <Text style={{ fontSize: 14, color: palette.textMuted, marginTop: 6, marginBottom: 18 }}>
            Pick any that fit — or skip this if nothing comes to mind.
          </Text>
          <View style={{ gap: 12 }}>
            {PAST_HELP_OPTIONS.map((o) => (
              <CheckboxOptionRow key={o.key} label={o.label} selected={pastHelp.includes(o.key)} onToggle={() => togglePastHelp(o.key)} />
            ))}
          </View>
        </View>
      )}

      {step === 6 && (
        <View style={styles.stepBody}>
          <View>
            <Text style={{ fontFamily: typography.serifMedium, fontSize: 32, color: palette.text }}>Your plan is ready.</Text>
            <Text style={{ fontSize: 15, color: palette.textMuted, lineHeight: 22, marginTop: 14 }}>
              A personalized daily rhythm across your focus areas — with streaks, rewards, and support whenever you need it. Two minutes a day is all it takes. There's also an egg waiting for you in Pets — pop in any time to hatch it.
            </Text>
            <View style={{ marginTop: 26 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: palette.textMuted }}>
                While you're here — how are you feeling right now?
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
                {MOODS.map((m, i) => (
                  <MoodOption key={m.label} mood={m} selected={selectedMood === i} onPress={() => pickMood(i)} />
                ))}
              </View>
              {selectedMood >= 0 && (
                <Text style={{ fontSize: 12.5, color: palette.textMuted, marginTop: 10 }}>
                  Logged — that's your first XP already banked, before you've even opened Home.
                </Text>
              )}
            </View>
          </View>
        </View>
      )}

      {step === 7 && (
        <View style={styles.stepBody}>
          <View>
            <Text style={{ fontFamily: typography.serifMedium, fontSize: 28, color: palette.text }}>Want a gentle nudge?</Text>
            <Text style={{ fontSize: 14, color: palette.textMuted, marginTop: 6, lineHeight: 20 }}>
              You'll get a reminder around 8pm, only on days you haven't checked in yet — never at night, never more than once a day. Turn it off anytime in Profile.
            </Text>
            <View style={{ marginTop: 22 }}>
              {notifsJustEnabled ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="check-sm" size={16} color={colors.good} strokeWidth={2.2} />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: palette.text }}>Reminders on</Text>
                </View>
              ) : (
                <Button title="Turn on reminders" variant="ghost" onPress={enableNotifsInline} />
              )}
            </View>
          </View>
        </View>
      )}
      </ScrollView>

      <View style={styles.dots}>
        {Array.from({ length: STEP_COUNT }, (_, i) => i).map((i) => (
          <View key={i} style={[styles.dot, i === step && styles.dotOn, { backgroundColor: i === step ? palette.accent : palette.surfaceAlt }]} />
        ))}
      </View>

      {step < STEP_COUNT - 1 ? (
        <Button
          title={step === 0 ? 'Get started' : step === 5 && pastHelp.length === 0 ? 'Skip' : 'Continue'}
          onPress={() => setStep((s) => s + 1)}
          disabled={step === 2 && !name.trim() || step === 4 && !motivation}
        />
      ) : (
        <Button title="Enter Équilibre" onPress={finish} loading={saving} />
      )}
      </View>
    </ScreenEnter>
  );
}

// AreaRow / RadioOptionRow / CheckboxOptionRow / MoodOption — each extracted
// out of its respective .map() call above so every row/option gets its own
// usePressScale() instance (a single shared scale value would animate every
// row in a list together on any one tap).
function AreaRow({ area, selected, onToggle }: { area: AreaOption; selected: boolean; onToggle: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onToggle}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="checkbox"
      accessibilityLabel={area.label}
      accessibilityState={{ checked: selected }}
    >
      <Animated.View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 14,
          backgroundColor: selected ? palette.surfaceAlt : palette.surface,
          borderWidth: 1.5, borderColor: selected ? palette.accent : palette.border,
          borderRadius: 16, padding: 16,
          transform: [{ scale }],
        }}
      >
        <View style={{
          width: 26, height: 26, borderRadius: 8, borderWidth: 2,
          borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
          backgroundColor: selected ? palette.accent : 'transparent',
        }}>
          {selected && <Icon name="check-sm" size={14} color="#fff" strokeWidth={2.2} />}
        </View>
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: area.color, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={area.icon} size={19} color="#fff" />
        </View>
        <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text }}>{area.label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function RadioOptionRow({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
    >
      <Animated.View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 14,
          backgroundColor: selected ? palette.surfaceAlt : palette.surface,
          borderWidth: 1.5, borderColor: selected ? palette.accent : palette.border,
          borderRadius: 16, padding: 16,
          transform: [{ scale }],
        }}
      >
        <View style={{
          width: 22, height: 22, borderRadius: 11, borderWidth: 2,
          borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
          backgroundColor: selected ? palette.accent : 'transparent',
        }}>
          {selected && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#fff' }} />}
        </View>
        <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text, flex: 1 }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function CheckboxOptionRow({ label, selected, onToggle }: { label: string; selected: boolean; onToggle: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onToggle}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
    >
      <Animated.View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 14,
          backgroundColor: selected ? palette.surfaceAlt : palette.surface,
          borderWidth: 1.5, borderColor: selected ? palette.accent : palette.border,
          borderRadius: 16, padding: 16,
          transform: [{ scale }],
        }}
      >
        <View style={{
          width: 26, height: 26, borderRadius: 8, borderWidth: 2,
          borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
          backgroundColor: selected ? palette.accent : 'transparent',
        }}>
          {selected && <Icon name="check-sm" size={14} color="#fff" strokeWidth={2.2} />}
        </View>
        <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text, flex: 1 }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function MoodOption({ mood, selected, onPress }: { mood: { icon: IconName; label: string }; selected: boolean; onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      hitSlop={6}
      accessibilityRole="radio"
      accessibilityLabel={mood.label}
      accessibilityState={{ checked: selected }}
    >
      <Animated.View style={{
        width: 44, height: 44, borderRadius: 22,
        backgroundColor: selected ? palette.accent : palette.surface,
        borderWidth: 1.5, borderColor: selected ? palette.accent : palette.border,
        alignItems: 'center', justifyContent: 'center',
        transform: [{ scale }],
      }}>
        <Icon name={mood.icon} size={22} color={selected ? palette.accentInk : palette.text} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1 },
  // width/maxWidth/alignSelf: on a phone this fills the screen exactly like
  // before (520 never binds under ~430pt). On wide web, without this the
  // whole column — logo, copy, focus-area grid, buttons — stretched across
  // the full browser width; checked live, this reads as unfinished the same
  // way the auth screens' missing/present maxWidth did (see AuthBackdrop's
  // header comment for the reverse case).
  wrap: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center', padding: 28, paddingTop: 60, paddingBottom: 36 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBody: { flex: 1, justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginVertical: 20 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotOn: { width: 20, borderRadius: 4 },
});
