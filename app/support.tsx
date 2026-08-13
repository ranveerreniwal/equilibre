// ============================================================================
// app/support.tsx — Support (ORIGINAL.html #s-support). Real,
// user-editable trusted contacts (ORIGINAL.html's "Mom" / "Mr. Rao" were
// hardcoded fakes with toast-only Call/Message buttons — replaced with a
// real local contact list + real tel:/sms: links), and professional
// helplines. Defaults to India (iCall, Vandrevala Foundation, AASRA, matching
// ORIGINAL.html's exact copy/numbers) but now reads the user's own Region
// setting (Settings → Region, lib/trackers.ts's REGION_KEY) and shows the
// matching verified national line instead — was hardcoded to India
// regardless of who was actually using the app. No Équilibre-branded contact
// block — there's no real support channel to put there, and a
// fake-but-real-looking email/phone on a crisis-adjacent screen is worse
// than not having one.
//
// Helpline data now comes from lib/crisis.ts (the same source
// lib/CrisisAccess.tsx and app/journal.tsx read) instead of its own separate
// hardcoded copy — was a second, independently-editable source of truth for
// the exact same numbers.
// ============================================================================

import React, { useState } from 'react';
import { View, ScrollView, Pressable, Linking, StyleSheet, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, BackButton, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import { useLocalState } from '../lib/localStore';
import { SUPPORT_CONTACTS_KEY, DEFAULT_SUPPORT_CONTACTS, SupportContact, REGION_KEY, DEFAULT_REGION } from '../lib/trackers';
import { GLOBAL_HELPLINE_DIRECTORY, helplinesForRegion, CULTURE_RESOURCES } from '../lib/crisis';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function SupportScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const [contacts, setContacts] = useLocalState<SupportContact[]>(SUPPORT_CONTACTS_KEY, DEFAULT_SUPPORT_CONTACTS);
  const [{ region }] = useLocalState(REGION_KEY, DEFAULT_REGION);
  const helplines = helplinesForRegion(region);
  const dirScale = usePressScale();

  function reachOut() {
    if (!helplines.length) return openDirectory();
    const digits = helplines[0].contact.replace(/\D/g, '');
    Linking.openURL(`tel:${digits}`).catch(() => show('Could not open the dialer', 'error'));
  }

  function openDirectory() {
    Linking.openURL(GLOBAL_HELPLINE_DIRECTORY.url).catch(() => show('Could not open that link', 'error'));
  }

  // CULTURE_RESOURCES mixes phone lines, text lines, and a plain resource
  // directory in one list (real orgs reach people differently) — this reads
  // each entry's own `contact` copy to decide what a tap should actually do,
  // rather than adding a `type` field that'd just restate what the text
  // already says.
  function openCultureResource(r: (typeof CULTURE_RESOURCES)[number]) {
    if (r.url) return Linking.openURL(r.url).catch(() => show('Could not open that link', 'error'));
    const textMatch = r.contact.match(/[Tt]ext\s+(\w+)\s+to\s+([\d-]+)/);
    if (textMatch) {
      const [, keyword, rawNumber] = textMatch;
      return Linking.openURL(`sms:${rawNumber.replace(/\D/g, '')}&body=${keyword}`).catch(() => show('Could not open messages', 'error'));
    }
    const digits = r.contact.replace(/\D/g, '');
    if (digits) return Linking.openURL(`tel:${digits}`).catch(() => show('Could not open the dialer', 'error'));
  }

  function callContact(c: SupportContact) {
    Linking.openURL(`tel:${c.phone}`).catch(() => show('Could not open the dialer', 'error'));
  }
  function messageContact(c: SupportContact) {
    Linking.openURL(`sms:${c.phone}`).catch(() => show('Could not open messages', 'error'));
  }

  // M20: permissive on purpose (real numbers vary — country codes, spaces,
  // parens) but still catches "that's not a phone number at all" — at least
  // 7 digits, and nothing beyond digits/+/spaces/dashes/parens.
  const PHONE_RE = /^[\d+()\-\s]{7,20}$/;

  function addContact() {
    prompt('Add a trusted contact', "Their name", (name) => {
      const n = (name ?? '').trim();
      if (!n) return;
      prompt('Add a trusted contact', `${n}'s phone number`, (phone) => {
        const p = (phone ?? '').trim();
        if (!p) return;
        if (!PHONE_RE.test(p) || p.replace(/\D/g, '').length < 7) {
          return show('That doesn\'t look like a phone number.', 'error');
        }
        setContacts((prev) => [...prev, { id: `c-${Date.now()}`, name: n, phone: p }]);
      }, 'plain-text', '', 'phone-pad');
    });
  }

  function removeContact(id: string) {
    confirm('Remove this contact?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => setContacts((prev) => prev.filter((c) => c.id !== id)) },
    ]);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. Prompt/Confirm
          are unaffected — both use a real <Modal>. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Prompt />
      <Confirm />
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
              <Button title="Call" size="sm" fullWidth={false} onPress={() => callContact(c)} style={{ flex: 1 }} />
              <Button title="Text" size="sm" variant="ghost" fullWidth={false} onPress={() => messageContact(c)} style={{ flex: 1 }} />
              <RemoveContactButton onPress={() => removeContact(c.id)} />

            </View>
          </View>
        ))}
        <Button title="+ Add a trusted contact" variant="ghost" size="sm" onPress={addContact} style={{ marginTop: contacts.length ? 10 : 0 }} />
      </Card>

      <SectionLabel>Professional helplines</SectionLabel>
      <Card>
        {helplines.length === 0 && (
          <Mini style={{ marginBottom: 8 }}>Set your region in Settings to see a local helpline here.</Mini>
        )}
        {helplines.map((h) => (
          <Text key={h.name} style={{ fontSize: 13.5, lineHeight: 24, color: palette.text }}>
            <Text style={{ fontWeight: '700' }}>{h.name}</Text> — {h.contact}
          </Text>
        ))}
        <Pressable onPress={openDirectory} onPressIn={dirScale.onPressIn} onPressOut={dirScale.onPressOut} style={{ marginTop: 8 }}>
          <Animated.View style={{ transform: [{ scale: dirScale.scale }] }}>
            <Mini style={{ textDecorationLine: 'underline' }}>{GLOBAL_HELPLINE_DIRECTORY.label}</Mini>
          </Animated.View>
        </Pressable>
        <Button title="Reach out now" icon="chat" onPress={reachOut} style={{ marginTop: 12 }} />
      </Card>

      <SectionLabel>Identity & culture support</SectionLabel>
      <Card>
        <Mini style={{ marginBottom: 8 }}>
          Support that understands what you're facing, for LGBTQ+ folks and specific cultural backgrounds.
        </Mini>
        {CULTURE_RESOURCES.map((r, i) => (
          <CultureResourceRow
            key={r.name}
            resource={r}
            isLast={i === CULTURE_RESOURCES.length - 1}
            onPress={() => openCultureResource(r)}
          />
        ))}
      </Card>
      </ScrollView>
    </ScreenEnter>
  );
}

// RemoveContactButton / CultureResourceRow — extracted out of their
// respective .map() calls above so each gets its own usePressScale()
// instance (a single shared scale value would animate every row in the
// list together on any one tap).
function RemoveContactButton({ onPress }: { onPress: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove contact">
      <Animated.View style={{ transform: [{ scale }] }}>
        <Text style={{ color: palette.textMuted, fontSize: 18 }}>×</Text>
      </Animated.View>
    </Pressable>
  );
}

function CultureResourceRow({
  resource,
  isLast,
  onPress,
}: {
  resource: (typeof CULTURE_RESOURCES)[number];
  isLast: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable key={resource.name} onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut}>
      <Animated.View
        style={[
          styles.contactRow,
          { borderBottomColor: palette.border },
          isLast && { borderBottomWidth: 0 },
          { transform: [{ scale }] },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: palette.text, fontSize: 13.5 }}>{resource.name}</Text>
          <Text style={{ color: palette.accent, fontSize: 12.5, marginTop: 2 }}>{resource.contact}</Text>
          <Mini style={{ fontSize: 11, marginTop: 2 }}>{resource.note}</Mini>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  contactRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
