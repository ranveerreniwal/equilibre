// ============================================================================
// app/about.tsx — About Équilibre: what the app is for, in plain terms,
// plus the version number. Distinct from app/tour.tsx ("How Équilibre
// works," a feature-by-feature map) — this is the mission/identity screen,
// reachable from Settings right below it.
// ============================================================================

import React from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Mini, BackButton } from '../lib/ui';
import { Logo } from '../lib/Logo';
import { typography } from '../lib/theme';
import { ScreenEnter } from '../lib/ScreenEnter';

const PILLARS = [
  { title: 'One place, not five apps', body: "Tobacco, alcohol, screen time, academics, and emotional wellbeing all live in the same streak, the same XP, the same day — instead of five separate trackers that never talk to each other." },
  { title: 'Built for a bad day, not just a good one', body: "A broken streak has a repair window. A missed check-in doesn't erase your history. Équilibre is designed to be honest about setbacks without punishing you for having one." },
  { title: 'Private by default', body: "Your journal is never sent anywhere for AI features unless you say yes, every time. See Privacy Policy for the specifics." },
];

export default function About() {
  const { palette } = useTheme();
  const router = useRouter();
  const version = Constants.expoConfig?.version ?? '0.1.0';

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <BackButton onPress={() => router.back()} />
          <Text variant="title">About Équilibre</Text>
        </View>

        <View style={{ alignItems: 'center', marginBottom: 24 }}>
          <Logo size={56} />
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: palette.text, marginTop: 10 }}>
            Équilibre
          </Text>
          <Mini style={{ marginTop: 2 }}>Version {version}</Mini>
        </View>

        <Card variant="tint" style={{ marginBottom: 16 }}>
          <Text style={{ fontSize: 14.5, color: palette.text, lineHeight: 21 }}>
            Équilibre — French for "balance" — is a day-to-day companion for the habits that
            actually make up a life: what you consume, how you move, how you feel, and how
            well you're doing in school. It's built on the idea that lasting change comes
            from small, honest, repeatable days, not willpower alone.
          </Text>
        </Card>

        {PILLARS.map((p) => (
          <View key={p.title} style={{ marginBottom: 16 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: palette.text, marginBottom: 4 }}>{p.title}</Text>
            <Text style={{ fontSize: 13.5, color: palette.textMuted, lineHeight: 19 }}>{p.body}</Text>
          </View>
        ))}

        <Mini style={{ marginTop: 12, textAlign: 'center' }}>Made with care, one small day at a time.</Mini>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
