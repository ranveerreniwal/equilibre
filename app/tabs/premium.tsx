// ============================================================================
// app/tabs/premium.tsx — Équilibre Premium (ORIGINAL.html #s-premium).
// Payments aren't connected yet, so this is a preview of what Premium will
// unlock — matching the original's own "Coming soon" disabled-button pattern.
// ============================================================================

import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, Mini, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';

const FEATURES = [
  'Unlimited calming sound tracks',
  'Deeper weekly insight reports',
  'Exclusive badges & themes',
  'Priority crisis support routing',
];

export default function PremiumScreen() {
  const { palette } = useTheme();
  const router = useRouter();

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Icon name="gem" size={22} color={palette.text} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 22, color: palette.text }}>Équilibre Premium</Text>
      </View>

      <Card variant="dark" style={{ alignItems: 'center' }}>
        <Text style={{ color: colors.pink, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase' }}>Free plan</Text>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 22, color: '#fff', marginTop: 6 }}>Unlock the full toolkit</Text>
      </Card>

      <Card>
        <Mini style={{ marginBottom: 10 }}>What you get</Mini>
        {FEATURES.map((f) => (
          <View key={f} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
            <Icon name="check" size={16} color={colors.good} strokeWidth={2} />
            <Text style={{ fontSize: 13.5, color: palette.text }}>{f}</Text>
          </View>
        ))}
      </Card>

      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Monthly</Mini>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 32, color: colors.roseDeep }}>
          ₹199<Text style={{ fontSize: 14, color: colors.mauve }}>/mo</Text>
        </Text>
        <View style={[styles.disabledBtn, { marginTop: 12 }]}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Coming soon</Text>
        </View>
      </Card>

      <Card style={{ alignItems: 'center' }}>
        <Mini>Yearly · save 33%</Mini>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 32, color: palette.text }}>
          ₹1,599<Text style={{ fontSize: 14, color: colors.mauve }}>/yr</Text>
        </Text>
        <View style={[styles.disabledBtnGhost, { borderColor: palette.border, marginTop: 12 }]}>
          <Text style={{ color: palette.text, fontWeight: '700' }}>Coming soon</Text>
        </View>
      </Card>

      <Mini style={{ textAlign: 'center', marginTop: 10 }}>
        Payments aren't connected yet — this screen is a preview of what Premium will unlock.
      </Mini>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  disabledBtn: {
    backgroundColor: colors.rose, opacity: 0.5, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 28,
  },
  disabledBtnGhost: {
    backgroundColor: '#fff', opacity: 0.5, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 28, borderWidth: 1.5,
  },
});
