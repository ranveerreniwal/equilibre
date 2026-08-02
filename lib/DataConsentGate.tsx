// ============================================================================
// lib/DataConsentGate.tsx — one-time data-collection re-consent for accounts
// created before this requirement existed.
// ----------------------------------------------------------------------------
// New signups now record explicit consent at signup time (a dedicated
// checkbox, separate from the Terms/Privacy agreement — see
// app/auth/signup.tsx, migration 0053). Existing accounts have
// profile.dataCollectionConsentedAt = null until they pass through here once.
//
// Mounted once at the app root (app/_layout.tsx), same pattern as
// CrisisAccess/LevelUpOverlay — no per-screen wiring. Unlike the AI-specific
// consent (lib/aiConsent.ts), there is no degraded/fallback mode: core app
// data (check-ins, journal, streak, XP) IS the product, so declining routes
// to the existing account-deletion flow instead of a reduced-functionality
// path. Not dismissible — no backdrop tap, no back-button close.
// ============================================================================

import React, { useState } from 'react';
import { Modal, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from './ThemeProvider';
import { typography } from './theme';
import { Text, Button, Card } from './ui';
import { useProfile } from './useProfile';
import { useFeedback } from './useFeedback';
import { usePrompt } from './usePrompt';
import { useConfirm } from './useConfirm';
import { supabase } from './supabase';
import { deleteMyAccount } from './auth';

export function DataConsentGate() {
  const { palette } = useTheme();
  const router = useRouter();
  const { profile, refresh } = useProfile();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const needsConsent = !!profile && !profile.dataCollectionConsentedAt;
  if (!needsConsent) return null;

  async function giveConsent() {
    setBusy(true);
    const { error } = await supabase.rpc('record_data_collection_consent');
    setBusy(false);
    if (error) return show(error.message, 'error');
    refresh();
  }

  // Same two-step pattern as app/tabs/profile.tsx's account deletion: a
  // real warning, then password re-entry — not one tap away from something
  // irreversible. deleteMyAccount() signs out internally on success; the
  // root Gate's own session watcher takes it from there.
  function declineAndDelete() {
    confirm(
      'Delete your account?',
      'Continuing requires consenting to data collection — declining means deleting your account instead. This permanently removes everything tied to it and cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', style: 'destructive', onPress: confirmDeletePhrase },
      ],
    );
  }

  function confirmDeletePhrase() {
    prompt(
      'Enter your password to confirm',
      'This is the last step — your account will be deleted immediately.',
      async (password) => {
        if (!password) return;
        setDeleting(true);
        const res = await deleteMyAccount(password);
        setDeleting(false);
        if (!res.ok) show(res.error, 'error');
      },
      'secure-text',
    );
  }

  return (
    <Modal transparent visible animationType="fade">
      <View style={styles.overlay}>
        <Feedback />
        <Prompt />
        <Confirm />
        <Card style={styles.card}>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 20, color: palette.text, marginBottom: 8 }}>
            Before you continue
          </Text>
          <Text style={{ fontSize: 13.5, color: palette.text, lineHeight: 20, marginBottom: 14 }}>
            Recent privacy law changes mean we need your explicit consent to keep collecting and using
            your data (check-ins, journal, streak, and everything else that makes Équilibre work) —
            something your account predates.
          </Text>
          <Text
            style={{ fontSize: 13, color: palette.accent, textDecorationLine: 'underline', marginBottom: 18 }}
            onPress={() => router.push('/privacy')}
          >
            Read the Privacy Policy
          </Text>
          <Button title="I consent" onPress={giveConsent} loading={busy} />
          <Button
            title="Decline & delete my account"
            variant="ghost"
            danger
            onPress={declineAndDelete}
            loading={deleting}
            style={{ marginTop: 8 }}
          />
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26,14,20,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: { width: '100%', maxWidth: 380 },
});
