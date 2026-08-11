// ============================================================================
// lib/CrisisAccess.tsx — persistent, always-reachable crisis support access.
// ----------------------------------------------------------------------------
// Mounted once at the app root (app/_layout.tsx), as a sibling to the root
// Stack, so it renders on every single screen — age gate, signup, mid
// check-in, journaling, focus lock, everywhere — with no per-screen wiring
// and no login gate. A small floating button rather than a header icon,
// because header structure varies wildly screen to screen and several
// screens (auth, onboarding) don't have a consistent header to hook into.
//
// Deliberately understated: the same quiet "ghost button" surface/border
// language used everywhere else in the app, a muted lifering icon, no badge,
// no pulsing, no accent color demanding attention. This should read as
// "always there if you need it," never as an alarm or an accusation.
//
// Resources: defaults to India-focused helplines (iCall, Vandrevala, AASRA —
// matching ORIGINAL.html's own Support screen exactly) but reads the user's
// own Region setting (Settings → Region) to show the matching verified
// national line instead, plus one link out to findahelpline.com,
// ThroughLine's verified directory of real crisis lines in 175+ countries,
// for anyone outside the regions with a hardcoded line.
// ============================================================================

import React, { useState } from 'react';
import { View, Pressable, Modal, Linking, StyleSheet } from 'react-native';
import { useSegments } from 'expo-router';
import { useTheme } from './ThemeProvider';
import { Text, Button } from './ui';
import { Icon } from './icons';
import { GLOBAL_HELPLINE_DIRECTORY, helplinesForRegion } from './crisis';
import { REGION_KEY, DEFAULT_REGION } from './trackers';
import { useLocalState } from './localStore';

export function CrisisAccess() {
  const { palette } = useTheme();
  const [open, setOpen] = useState(false);
  const [{ region }] = useLocalState(REGION_KEY, DEFAULT_REGION);
  const helplines = helplinesForRegion(region);
  // Design audit fix: a fixed bottom:100 (chosen to clear the tab bar) sat
  // needlessly high on every pushed/detail screen, which has no tab bar to
  // clear — that's why it kept landing on top of real content (a card's
  // trailing line, a stat row) on screens like Settings/Tobacco. Only the
  // 5 tab-root screens actually need the tab-bar clearance; every other
  // screen can sit much closer to the true bottom edge.
  const segments = useSegments();
  const onTabs = segments[0] === 'tabs';

  function callHelpline(contact: string) {
    const digits = contact.replace(/\D/g, '');
    if (!digits) return;
    Linking.openURL(`tel:${digits}`).catch(() => {});
  }

  function openDirectory() {
    Linking.openURL(GLOBAL_HELPLINE_DIRECTORY.url).catch(() => {});
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        // No hitSlop: this FAB already sits on top of real screen content on
        // several screens (e.g. Profile's Parental controls row, Study's
        // work-length pills) because its position is fixed to the viewport
        // while the content beneath it scrolls. A hitSlop here would grow
        // its invisible tap target past its own visible circle and steal
        // taps meant for whatever card/button happens to be underneath —
        // on top of the visible overlap, which is bad enough on its own.
        style={[
          styles.fab,
          { backgroundColor: palette.surface, borderColor: palette.border, bottom: onTabs ? 100 : 28 },
        ]}
      >
        <Icon name="lifering" size={20} color={palette.textMuted} />
      </Pressable>

      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={{ fontWeight: '700', fontSize: 17, color: palette.text }}>
              Feeling overwhelmed?
            </Text>
            <Text variant="muted" style={{ marginTop: 6, fontSize: 13.5, lineHeight: 19 }}>
              You're not alone. These are free, confidential, and one tap away.
            </Text>

            <View style={{ marginTop: 16, gap: 2 }}>
              {helplines.map((h) => (
                <Pressable key={h.name} onPress={() => callHelpline(h.contact)} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontWeight: '600' }}>{h.name}</Text>
                    <Text style={{ color: palette.accent }}>{h.contact}</Text>
                  </View>
                  <Text variant="muted" style={{ fontSize: 11 }}>{h.note}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable onPress={openDirectory} style={[styles.row, { marginTop: 6 }]}>
              <Text style={{ color: palette.textMuted, fontSize: 13, textDecorationLine: 'underline' }}>
                {GLOBAL_HELPLINE_DIRECTORY.label}
              </Text>
            </Pressable>

            <Text variant="muted" style={{ fontSize: 11.5, marginTop: 14, lineHeight: 16 }}>
              If you're in immediate danger, contact local emergency services.
            </Text>

            <Button title="Close" variant="ghost" onPress={() => setOpen(false)} style={{ marginTop: 14 }} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 18,
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26,14,20,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  row: {
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
