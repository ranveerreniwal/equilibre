// ============================================================================
// app/onboarding.tsx — the 4-step first-run flow from ORIGINAL.html's #ob.
// ----------------------------------------------------------------------------
// Runs once after signup, before Home: intro -> name -> focus-area picker ->
// "plan ready". Saves display_name + focus_areas to the profile; app/_layout
// routes here whenever a signed-in user's focus_areas is still null.
// ============================================================================

import React, { useState } from 'react';
import { View, StyleSheet, Pressable, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button } from '../lib/ui';
import { Icon, IconName } from '../lib/icons';
import { Logo } from '../lib/Logo';
import { colors, typography } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { useFeedback } from '../lib/useFeedback';
import { useMarkOnboardingDone } from './_layout';

interface AreaOption { key: string; label: string; icon: IconName; color: string }
const AREAS: AreaOption[] = [
  { key: 'tobacco', label: 'Tobacco', icon: 'tobacco', color: colors.catTobacco },
  { key: 'alcohol', label: 'Alcohol', icon: 'alcohol', color: colors.catAlcohol },
  { key: 'mind', label: 'Emotional wellbeing', icon: 'mind', color: colors.catMind },
  { key: 'study', label: 'Academics', icon: 'academics', color: colors.catStudy },
  { key: 'screen', label: 'Technology', icon: 'screen', color: colors.catScreen },
];
// Matches ORIGINAL.html's default-selected onboarding options exactly.
const DEFAULT_SELECTED = ['tobacco', 'mind', 'study', 'screen'];

export default function Onboarding() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const markOnboardingDone = useMarkOnboardingDone();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>(DEFAULT_SELECTED);
  const [saving, setSaving] = useState(false);

  function toggleArea(key: string) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function finish() {
    setSaving(true);
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) { setSaving(false); return; }
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: name.trim() || 'Friend', focus_areas: selected })
      .eq('id', uid);
    setSaving(false);
    if (error) return show(error.message, 'error');
    markOnboardingDone();
    router.replace('/tabs');
  }

  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg }]}>
      <Feedback />
      <View style={styles.logoRow}>
        <Logo size={26} />
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: palette.text }}>Équilibre</Text>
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
              style={{
                marginTop: 20, borderWidth: 1.5, borderColor: palette.border, borderRadius: 16,
                padding: 16, fontSize: 18, fontFamily: typography.serif, color: palette.text, textAlign: 'center',
              }}
            />
          </View>
        </View>
      )}

      {step === 2 && (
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
                    backgroundColor: sel ? colors.blush : palette.surface,
                    borderWidth: 1.5, borderColor: sel ? colors.rose : palette.border,
                    borderRadius: 16, padding: 16,
                  }}
                >
                  <View style={{
                    width: 26, height: 26, borderRadius: 8, borderWidth: 2,
                    borderColor: colors.pink, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: sel ? colors.rose : 'transparent',
                  }}>
                    {sel && <Icon name="check-sm" size={14} color="#fff" strokeWidth={2.2} />}
                  </View>
                  <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: a.color, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={a.icon} size={19} color="#fff" />
                  </View>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: sel ? colors.ink : palette.text }}>{a.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {step === 3 && (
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
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.dot, i === step && styles.dotOn, { backgroundColor: i === step ? colors.rose : colors.blushDeep }]} />
        ))}
      </View>

      {step < 3 ? (
        <Button
          title={step === 0 ? 'Get started' : 'Continue'}
          onPress={() => setStep((s) => s + 1)}
          disabled={step === 1 && !name.trim()}
        />
      ) : (
        <Button title="Enter Équilibre" onPress={finish} loading={saving} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 28, paddingTop: 60, paddingBottom: 36 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBody: { flex: 1, justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginVertical: 20 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotOn: { width: 20, borderRadius: 4 },
});
