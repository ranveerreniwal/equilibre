// ============================================================================
// app/settings.tsx — profile, theme, weekly PDF, more, logout.
// ----------------------------------------------------------------------------
// Dark mode toggle (persisted via ThemeProvider), the weekly reflection PDF
// export, entry points to the extra screens (Badges, Quotes, Sounds), and sign
// out. Kept simple and calm.
// ============================================================================

import React, { useState } from 'react';
import { ScrollView, View, Switch, StyleSheet, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button, BackButton } from '../lib/ui';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import { useProfile } from '../lib/useProfile';
import { logout, deleteMyAccount } from '../lib/auth';
import { exportWeeklyPdf } from '../lib/pdf';

export default function Settings() {
  const { palette, isDark, toggle } = useTheme();
  const router = useRouter();
  const { profile } = useProfile();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function onExport() {
    setExporting(true);
    const res = await exportWeeklyPdf();
    setExporting(false);
    if (!res.ok) show(res.error, 'error');
  }

  async function onLogout() {
    await logout();
    router.replace('/auth');
  }

  // Two real steps for something this irreversible: an explicit warning,
  // then typing a confirmation phrase — not just a single tap away.
  function onDeleteAccount() {
    confirm(
      'Delete your account?',
      'This permanently deletes your account and everything tied to it — journal entries, check-ins, wins, letters, community posts, guardian links, all of it. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', style: 'destructive', onPress: confirmDeletePhrase },
      ],
    );
  }

  function confirmDeletePhrase() {
    prompt(
      'Type DELETE to confirm',
      'This is the last step — your account will be deleted immediately.',
      async (text) => {
        if (text?.trim().toUpperCase() !== 'DELETE') return;
        setDeleting(true);
        const res = await deleteMyAccount();
        setDeleting(false);
        if (!res.ok) return show(res.error, 'error');
        router.replace('/auth');
      },
    );
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Feedback />
      <Prompt />
      <Confirm />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Settings</Text>
      </View>

      {/* Profile */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={{ fontWeight: '700', color: palette.text, fontSize: 16 }}>{profile?.displayName ?? 'Friend'}</Text>
        <Text variant="muted" style={{ fontSize: 12, marginTop: 4 }}>
          {profile?.accountType === 'adult' ? 'Adult account' :
            profile?.linkMode === 'linked' ? 'Under-18 · linked to a guardian' : 'Under-18 · private account'}
        </Text>
        <Text variant="muted" style={{ fontSize: 12, marginTop: 2 }}>{profile?.xp ?? 0} XP · {profile?.streak ?? 0}-day streak</Text>
      </View>

      {/* Dark mode */}
      <View style={[styles.row, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: palette.text }}>Dark mode</Text>
          <Text variant="muted" style={{ fontSize: 12 }}>High-contrast, easy on the eyes</Text>
        </View>
        <Switch
          value={isDark}
          onValueChange={toggle}
          trackColor={{ true: palette.accent, false: palette.border }}
          thumbColor={Platform.OS === 'android' ? palette.surface : undefined}
        />
      </View>

      {/* Weekly PDF */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 6 }}>Weekly reflection</Text>
        <Text variant="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          A warm summary of your week as a PDF. Your journal is never included.
        </Text>
        <Button title="Export weekly PDF" onPress={onExport} loading={exporting} />
      </View>

      {/* More screens */}
      <Text variant="label" style={{ marginTop: 8, marginBottom: 10 }}>More</Text>
      <Button title="🏅 Badges" variant="ghost" onPress={() => router.push('/badges')} />
      <Button title="📖 Wisdom & quotes" variant="ghost" onPress={() => router.push('/quotes')} />
      <Button title="Privacy Policy" variant="ghost" onPress={() => router.push('/privacy')} />
      <Button title="Terms of Service" variant="ghost" onPress={() => router.push('/terms')} />

      {/* Logout */}
      <Button title="Sign out" onPress={onLogout} style={{ marginTop: 20 }} />

      {/* Danger zone */}
      <Text variant="label" style={{ marginTop: 24, marginBottom: 10 }}>Danger zone</Text>
      <Button
        title="Delete my account"
        variant="ghost"
        danger
        onPress={onDeleteAccount}
        loading={deleting}
      />
      <Text variant="muted" style={{ fontSize: 11, marginTop: 6, textAlign: 'center' }}>
        Permanently deletes your account and everything tied to it. Cannot be undone.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 12 },
});
