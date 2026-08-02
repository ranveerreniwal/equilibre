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

import React, { useState } from 'react';
import { View, StyleSheet, Pressable, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button, BackButton } from '../lib/ui';
import { Icon } from '../lib/icons';
import { Logo } from '../lib/Logo';
import { typography } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { useFeedback } from '../lib/useFeedback';
import { useMarkOnboardingDone } from './_layout';
import { setJSON, sanitizeName } from '../lib/localStore';
import { AREAS, DEFAULT_SELECTED } from '../lib/focusAreas';
import { TOUR_FEATURES } from '../lib/featureTour';
import {
  ONBOARDING_CONTEXT_KEY, OnboardingMotivation, OnboardingPastHelp,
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
  const STEP_COUNT = 7;

  function toggleArea(key: string) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function togglePastHelp(key: OnboardingPastHelp) {
    setPastHelp((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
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
    markOnboardingDone();
    router.replace('/tabs');
  }

  return (
    <View style={[styles.outer, { backgroundColor: palette.bg }]}>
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
            {AREAS.map((a) => {
              const sel = selected.includes(a.key);
              return (
                <Pressable
                  key={a.key}
                  onPress={() => toggleArea(a.key)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 14,
                    backgroundColor: sel ? palette.surfaceAlt : palette.surface,
                    borderWidth: 1.5, borderColor: sel ? palette.accent : palette.border,
                    borderRadius: 16, padding: 16,
                  }}
                >
                  <View style={{
                    width: 26, height: 26, borderRadius: 8, borderWidth: 2,
                    borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: sel ? palette.accent : 'transparent',
                  }}>
                    {sel && <Icon name="check-sm" size={14} color="#fff" strokeWidth={2.2} />}
                  </View>
                  <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: a.color, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={a.icon} size={19} color="#fff" />
                  </View>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text }}>{a.label}</Text>
                </Pressable>
              );
            })}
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
            {MOTIVATION_OPTIONS.map((o) => {
              const sel = motivation === o.key;
              return (
                <Pressable
                  key={o.key}
                  onPress={() => setMotivation(o.key)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 14,
                    backgroundColor: sel ? palette.surfaceAlt : palette.surface,
                    borderWidth: 1.5, borderColor: sel ? palette.accent : palette.border,
                    borderRadius: 16, padding: 16,
                  }}
                >
                  <View style={{
                    width: 22, height: 22, borderRadius: 11, borderWidth: 2,
                    borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: sel ? palette.accent : 'transparent',
                  }}>
                    {sel && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#fff' }} />}
                  </View>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text, flex: 1 }}>{o.label}</Text>
                </Pressable>
              );
            })}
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
            {PAST_HELP_OPTIONS.map((o) => {
              const sel = pastHelp.includes(o.key);
              return (
                <Pressable
                  key={o.key}
                  onPress={() => togglePastHelp(o.key)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 14,
                    backgroundColor: sel ? palette.surfaceAlt : palette.surface,
                    borderWidth: 1.5, borderColor: sel ? palette.accent : palette.border,
                    borderRadius: 16, padding: 16,
                  }}
                >
                  <View style={{
                    width: 26, height: 26, borderRadius: 8, borderWidth: 2,
                    borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: sel ? palette.accent : 'transparent',
                  }}>
                    {sel && <Icon name="check-sm" size={14} color="#fff" strokeWidth={2.2} />}
                  </View>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text, flex: 1 }}>{o.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {step === 6 && (
        <View style={styles.stepBody}>
          <View>
            <Text style={{ fontFamily: typography.serifMedium, fontSize: 32, color: palette.text }}>Your plan is ready.</Text>
            <Text style={{ fontSize: 15, color: palette.textMuted, lineHeight: 22, marginTop: 14 }}>
              A personalized daily rhythm across your focus areas — with streaks, rewards, and support whenever you need it. Two minutes a day is all it takes.
            </Text>
          </View>
        </View>
      )}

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
    </View>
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
