// ============================================================================
// app/tabs/support.tsx — Support (ORIGINAL.html #s-support). Real,
// user-editable trusted contacts (ORIGINAL.html's "Mom" / "Mr. Rao" were
// hardcoded fakes with toast-only Call/Message buttons — replaced with a
// real local contact list + real tel:/sms: links), a static Équilibre
// contact block (clearly marked as a placeholder), and professional
// helplines (India — iCall, Vandrevala Foundation, AASRA, matching
// ORIGINAL.html's exact copy/numbers).
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Pressable, Linking, Alert, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, BackButton } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { useLocalState } from '../../lib/localStore';
import { SUPPORT_CONTACTS_KEY, DEFAULT_SUPPORT_CONTACTS, SupportContact } from '../../lib/trackers';

const HELPLINES = [
  { name: 'iCall', number: '9152987821' },
  { name: 'Vandrevala Foundation', number: '1860 2662 345' },
  { name: 'AASRA', number: '9820466726' },
];

const EQUILIBRE_CONTACT = {
  email: 'support@equilibre.app',
  phone: '+1 (000) 000-0000',
};

export default function SupportScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const [contacts, setContacts] = useLocalState<SupportContact[]>(SUPPORT_CONTACTS_KEY, DEFAULT_SUPPORT_CONTACTS);

  function reachOut() {
    Linking.openURL(`tel:${HELPLINES[0].number}`).catch(() => show('Could not open the dialer', 'error'));
  }

  function callContact(c: SupportContact) {
    Linking.openURL(`tel:${c.phone}`).catch(() => show('Could not open the dialer', 'error'));
  }
  function messageContact(c: SupportContact) {
    Linking.openURL(`sms:${c.phone}`).catch(() => show('Could not open messages', 'error'));
  }

  function addContact() {
    Alert.prompt?.('Add a trusted contact', "Their name", (name) => {
      const n = (name ?? '').trim();
      if (!n) return;
      Alert.prompt?.('Add a trusted contact', `${n}'s phone number`, (phone) => {
        const p = (phone ?? '').trim();
        if (!p) return;
        setContacts((prev) => [...prev, { id: `c-${Date.now()}`, name: n, phone: p }]);
      }, 'plain-text', '', 'phone-pad');
    });
  }

  function removeContact(id: string) {
    Alert.alert('Remove this contact?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => setContacts((prev) => prev.filter((c) => c.id !== id)) },
    ]);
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
        {contacts.length === 0 && (
          <Mini style={{ marginBottom: 10 }}>No contacts yet — add someone you trust.</Mini>
        )}
        {contacts.map((c, i) => (
          <View key={c.id} style={[styles.contactRow, { borderBottomColor: palette.border }, i === contacts.length - 1 && { borderBottomWidth: 0 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Icon name="person1" size={17} color={palette.text} />
              <Text style={{ fontWeight: '600', color: palette.text }} numberOfLines={1}>{c.name}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Button title="Call" size="sm" onPress={() => callContact(c)} style={{ width: 72 }} />
              <Button title="Text" size="sm" variant="ghost" onPress={() => messageContact(c)} style={{ width: 68 }} />
              <Pressable onPress={() => removeContact(c.id)} hitSlop={8}>
                <Text style={{ color: colors.mauveSoft, fontSize: 18 }}>×</Text>
              </Pressable>
            </View>
          </View>
        ))}
        <Button title="+ Add a trusted contact" variant="ghost" size="sm" onPress={addContact} style={{ marginTop: contacts.length ? 10 : 0 }} />
      </Card>

      <SectionLabel>Équilibre</SectionLabel>
      <Card>
        <Mini style={{ marginBottom: 8 }}>PLACEHOLDER — replace with real contact details before release</Mini>
        <Text style={{ fontSize: 13.5, lineHeight: 22, color: palette.text }}>
          <Text style={{ fontWeight: '700' }}>Email</Text> — {EQUILIBRE_CONTACT.email}{'\n'}
          <Text style={{ fontWeight: '700' }}>Phone</Text> — {EQUILIBRE_CONTACT.phone}
        </Text>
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
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
