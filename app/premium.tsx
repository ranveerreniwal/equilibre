// ============================================================================
// app/premium.tsx — Équilibre Premium (ORIGINAL.html #s-premium).
// Real payments aren't connected (no payment processor wired up), but
// ORIGINAL.html's own toggle IS functional — it flips local state and
// actually gates content (some Mind sound tracks). This matches that: a real
// mock upgrade/cancel, honest about not charging any money.
// ============================================================================

import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Mini, Button, BackButton } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors, typography } from '../lib/theme';
import { useLocalState } from '../lib/localStore';
import { PREMIUM_KEY, DEFAULT_PREMIUM, PremiumPlan } from '../lib/trackers';
import { useFeedback } from '../lib/useFeedback';
import { useConfirm } from '../lib/useConfirm';
import { ScreenEnter } from '../lib/ScreenEnter';

const FEATURES = [
  'Unlimited calming sound tracks',
  'Deeper weekly insight reports',
  'Exclusive badges & themes',
  'Priority crisis support routing',
];

export default function PremiumScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { confirm, Confirm } = useConfirm();
  const [premium, setPremium] = useLocalState(PREMIUM_KEY, DEFAULT_PREMIUM);
  const isPremium = premium.plan !== 'free';

  function upgrade(plan: PremiumPlan) {
    setPremium({ plan });
    show('Premium unlocked — no real payment was taken (not wired up yet)', 'success');
  }
  function cancel() {
    confirm('Cancel Premium?', undefined, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel', style: 'destructive', onPress: () => setPremium({ plan: 'free' }) },
    ]);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. Confirm is
          unaffected — it uses a real <Modal>. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Confirm />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Icon name="gem" size={22} color={palette.text} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 22, color: palette.text }}>Équilibre Premium</Text>
      </View>

      <Card variant="dark" style={{ alignItems: 'center' }}>
        <Text style={{ color: colors.pink, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase' }}>
          {isPremium ? `Premium · ${premium.plan}` : 'Free plan'}
        </Text>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 22, color: '#fff', marginTop: 6 }}>
          {isPremium ? 'You have the full toolkit' : 'Unlock the full toolkit'}
        </Text>
      </Card>

      <Card>
        <Mini style={{ marginBottom: 10 }}>What you get</Mini>
        {FEATURES.map((f) => (
          <View key={f} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
            <Icon name="check" size={16} color={isPremium ? palette.good : palette.textMuted} strokeWidth={2} />
            <Text style={{ fontSize: 13.5, color: palette.text }}>{f}</Text>
          </View>
        ))}
      </Card>

      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Monthly</Mini>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 32, color: palette.accent }}>
          ₹199<Text style={{ fontSize: 14, color: palette.textMuted }}>/mo</Text>
        </Text>
        {premium.plan === 'monthly' ? (
          <Mini style={{ marginTop: 12, color: palette.good }}>Current plan</Mini>
        ) : (
          <Button title="Upgrade" size="sm" onPress={() => upgrade('monthly')} style={{ marginTop: 12, maxWidth: 200 }} />
        )}
      </Card>

      <Card style={{ alignItems: 'center' }}>
        <Mini>Yearly · save 33%</Mini>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 32, color: palette.text }}>
          ₹1,599<Text style={{ fontSize: 14, color: palette.textMuted }}>/yr</Text>
        </Text>
        {premium.plan === 'yearly' ? (
          <Mini style={{ marginTop: 12, color: palette.good }}>Current plan</Mini>
        ) : (
          <Button title="Upgrade" variant="ghost" size="sm" onPress={() => upgrade('yearly')} style={{ marginTop: 12, maxWidth: 200 }} />
        )}
      </Card>

      {isPremium && <Button title="Cancel Premium" variant="ghost" size="sm" onPress={cancel} style={{ marginTop: 4 }} />}

      <Mini style={{ textAlign: 'center', marginTop: 10 }}>
        No payment processor is wired up yet — upgrading here is a real toggle (it actually unlocks content) but doesn't charge any money.
      </Mini>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
});
