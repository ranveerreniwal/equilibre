// ============================================================================
// app/tabs/support.tsx — Support (ORIGINAL.html #s-support). Trusted
// contacts, professional helplines (India — iCall, Vandrevala Foundation,
// AASRA, matching ORIGINAL.html's exact copy/numbers), reach-out-now.
// ============================================================================

import React from 'react';
import { View, ScrollView, Linking, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Button, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';

const HELPLINES = [
  { name: 'iCall', number: '9152987821' },
  { name: 'Vandrevala Foundation', number: '1860 2662 345' },
  { name: 'AASRA', number: '9820466726' },
];

export default function SupportScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();

  function reachOut() {
    Linking.openURL(`tel:${HELPLINES[0].number}`).catch(() => show('Could not open the dialer', 'error'));
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Icon name="lifering" size={22} color={palette.text} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Support</Text>
      </View>

      <Card variant="tint">
        <Text style={{ fontSize: 14, lineHeight: 20, color: palette.text }}>
          You reached out — that takes courage. Here's help, always one tap away. If you're in immediate danger, contact local emergency services.
        </Text>
      </Card>

      <SectionLabel>Trusted contacts</SectionLabel>
      <Card>
        <View style={styles.contactRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="person1" size={17} color={palette.text} />
            <Text style={{ fontWeight: '600', color: palette.text }}>Mom</Text>
          </View>
          <Button title="Call" size="sm" onPress={() => show('Calling…', 'info')} style={{ width: 84 }} />
        </View>
        <View style={[styles.contactRow, { borderBottomWidth: 0 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="person2" size={17} color={palette.text} />
            <Icon name="school" size={15} color={palette.textMuted} />
            <Text style={{ fontWeight: '600', color: palette.text }}>Mr. Rao (counsellor)</Text>
          </View>
          <Button title="Message" size="sm" onPress={() => show('Messaging…', 'info')} style={{ width: 96 }} />
        </View>
      </Card>

      <SectionLabel>Professional helplines</SectionLabel>
      <Card>
        {HELPLINES.map((h) => (
          <Text key={h.name} style={{ fontSize: 13.5, lineHeight: 24, color: palette.text }}>
            <Text style={{ fontWeight: '700' }}>{h.name}</Text> — {h.number}
          </Text>
        ))}
        <Button title="Reach out now" icon="chat" onPress={reachOut} style={{ marginTop: 12 }} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  contactRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(26,14,20,0.09)',
  },
});
