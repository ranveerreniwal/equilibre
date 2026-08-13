// ============================================================================
// app/settings.tsx — profile, theme, weekly PDF, more, logout.
// ----------------------------------------------------------------------------
// Profile summary, a link to the theme picker (on the You tab — see that
// screen for why it isn't duplicated here), the weekly reflection PDF
// export, entry points to the extra screens (Badges, Quotes, Sounds), and
// sign out. Kept simple and calm.
// ============================================================================

import React, { useEffect, useState } from 'react';
import { ScrollView, View, Pressable, StyleSheet, Animated } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Button, BackButton, Card, Switch, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import { useProfile } from '../lib/useProfile';
import { logout, deleteMyAccount } from '../lib/auth';
import { exportWeeklyPdf } from '../lib/pdf';
import { supabase } from '../lib/supabase';
import { AREAS } from '../lib/focusAreas';
import { REGIONS } from '../lib/crisis';
import { REGION_KEY, DEFAULT_REGION } from '../lib/trackers';
import { getCamouflageEnabled, setCamouflageEnabled } from '../lib/camouflage';
import { isAppLockEnabled, enableAppLock, disableAppLock, hasDecoyPin } from '../lib/appLock';
import { useLocalState } from '../lib/localStore';
import { getMfaStatus, enrollMfa, confirmMfaEnrollment, disableMfa, EnrollResult } from '../lib/mfa';
import { ScreenEnter } from '../lib/ScreenEnter';

export default function Settings() {
  const { palette } = useTheme();
  const router = useRouter();
  const { profile, refresh } = useProfile();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const [exporting, setExporting] = useState(false);
  // Local editing state, seeded from the real profile once it loads —
  // undefined means "not yet touched," so an empty selection (deliberately
  // deselecting everything) doesn't get confused with "hasn't loaded yet."
  const [editingAreas, setEditingAreas] = useState<string[] | undefined>(undefined);
  const [savingAreas, setSavingAreas] = useState(false);
  const selectedAreas = editingAreas ?? profile?.focusAreas ?? [];
  const areasChanged = editingAreas !== undefined
    && JSON.stringify([...editingAreas].sort()) !== JSON.stringify([...(profile?.focusAreas ?? [])].sort());

  function toggleArea(key: string) {
    setEditingAreas((prev) => {
      const base = prev ?? profile?.focusAreas ?? [];
      return base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
    });
  }

  async function saveAreas() {
    if (!editingAreas) return;
    setSavingAreas(true);
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) { setSavingAreas(false); return show('Not signed in.', 'error'); }
    const { error } = await supabase.from('profiles').update({ focus_areas: editingAreas }).eq('id', uid);
    setSavingAreas(false);
    if (error) return show(error.message, 'error');
    setEditingAreas(undefined);
    show('Focus areas updated', 'success');
    refresh();
  }
  const [deleting, setDeleting] = useState(false);
  const [{ region }, setRegionState] = useLocalState(REGION_KEY, DEFAULT_REGION);
  const [camouflageEnabled, setCamouflageEnabledState] = useState(false);
  useEffect(() => { getCamouflageEnabled().then(setCamouflageEnabledState); }, []);
  async function onToggleCamouflage(next: boolean) {
    await setCamouflageEnabled(next);
    setCamouflageEnabledState(next);
  }

  const [appLockEnabled, setAppLockEnabledState] = useState(false);
  const [decoyPinSet, setDecoyPinSet] = useState(false);
  useEffect(() => {
    isAppLockEnabled().then(setAppLockEnabledState);
    hasDecoyPin().then(setDecoyPinSet);
  }, []);

  const PIN_RE = /^\d{4,8}$/;

  function setupAppLock() {
    prompt('Set a PIN', 'Choose a 4-8 digit PIN to lock Équilibre.', (pin) => {
      const p = (pin ?? '').trim();
      if (!PIN_RE.test(p)) return show('PIN must be 4-8 digits.', 'error');
      confirm(
        'Add a decoy PIN too?',
        "A separate PIN that opens a version of the app where Journal and Community show nothing real — for a moment when you're forced to hand over your phone. Optional.",
        [
          { text: 'Skip', onPress: () => finishAppLockSetup(p) },
          { text: 'Add decoy PIN', onPress: () => promptDecoyPin(p) },
        ],
      );
    }, 'secure-text', '', 'number-pad');
  }

  function promptDecoyPin(realPin: string) {
    prompt('Set a decoy PIN', 'Must be different from your real PIN.', (pin) => {
      const p = (pin ?? '').trim();
      if (!PIN_RE.test(p)) return show('PIN must be 4-8 digits.', 'error');
      if (p === realPin) return show('Decoy PIN must be different from your real PIN.', 'error');
      finishAppLockSetup(realPin, p);
    }, 'secure-text', '', 'number-pad');
  }

  async function finishAppLockSetup(realPin: string, decoyPin?: string) {
    await enableAppLock(realPin, decoyPin);
    setAppLockEnabledState(true);
    setDecoyPinSet(!!decoyPin);
    show('PIN lock enabled', 'success');
  }

  function turnOffAppLock() {
    confirm('Turn off PIN lock?', "You'll no longer need a PIN to open Équilibre.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Turn off', style: 'destructive', onPress: async () => {
          await disableAppLock();
          setAppLockEnabledState(false);
          setDecoyPinSet(false);
          show('PIN lock turned off', 'success');
        },
      },
    ]);
  }

  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaPending, setMfaPending] = useState<EnrollResult | null>(null);
  useEffect(() => { getMfaStatus().then((s) => { setMfaEnabled(s.enrolled); setMfaFactorId(s.factorId); }); }, []);

  async function startMfaEnroll() {
    const res = await enrollMfa();
    if (!res.ok) return show(res.error, 'error');
    setMfaPending(res.data);
  }

  function confirmMfaCode() {
    if (!mfaPending) return;
    prompt('Enter the 6-digit code', 'From the authenticator app you just added this key to.', async (text) => {
      const code = (text ?? '').trim();
      if (code.length !== 6) return show('Enter the 6-digit code.', 'error');
      const res = await confirmMfaEnrollment(mfaPending.factorId, code);
      if (!res.ok) return show(res.error, 'error');
      setMfaEnabled(true);
      setMfaFactorId(mfaPending.factorId);
      setMfaPending(null);
      show('Two-factor authentication is on', 'success');
    }, 'plain-text', '', 'number-pad');
  }

  function turnOffMfa() {
    if (!mfaFactorId) return;
    confirm('Turn off two-factor authentication?', "You'll only need your password to sign in.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Turn off', style: 'destructive', onPress: async () => {
          const res = await disableMfa(mfaFactorId);
          if (!res.ok) return show(res.error, 'error');
          setMfaEnabled(false);
          setMfaFactorId(null);
          show('Two-factor authentication turned off', 'success');
        },
      },
    ]);
  }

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
      'Enter your password to confirm',
      'This is the last step — your account will be deleted immediately.',
      async (password) => {
        if (!password) return;
        setDeleting(true);
        const res = await deleteMyAccount(password);
        setDeleting(false);
        if (!res.ok) return show(res.error, 'error');
        router.replace('/auth');
      },
      'secure-text',
    );
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute', which needs the actual screen
          as its positioning context, not the ScrollView's own scrolling
          content — rendered as a sibling of the ScrollView here instead of
          inside it, or a toast fired from something below the fold renders
          off-screen above whatever's currently visible. Prompt/Confirm are
          unaffected — both use a real <Modal>, which already escapes the
          normal view tree. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Prompt />
      <Confirm />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Settings</Text>
      </View>

      {/* Profile */}
      <Card style={{ marginBottom: 12 }}>
        <Text style={{ fontWeight: '700', color: palette.text, fontSize: 16 }}>{profile?.displayName ?? 'Friend'}</Text>
        <Text variant="muted" style={{ fontSize: 12, marginTop: 4 }}>
          {profile?.accountType === 'adult' ? 'Adult account' :
            profile?.linkMode === 'linked' ? 'Under-18 · linked to a guardian' : 'Under-18 · private account'}
        </Text>
        <Text variant="muted" style={{ fontSize: 12, marginTop: 2 }}>{profile?.xp ?? 0} XP · {profile?.streak ?? 0}-day streak</Text>
      </Card>

      {/* Focus areas — onboarding's own copy ("Choose any — you can change
          this later") promised this, but until now there was nowhere to
          actually do it: focus_areas was written once at onboarding and
          never editable again, so anyone who onboarded before a newer area
          (e.g. Vaping) existed had no way to add it short of a fresh
          account. Same toggle list and visual pattern as onboarding's own
          picker (lib/focusAreas.ts), just editable after the fact. */}
      <Card style={{ marginBottom: 12 }}>
        <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 10 }}>Focus areas</Text>
        <View style={{ gap: 8 }}>
          {AREAS.map((a) => (
            <FocusAreaRow key={a.key} area={a} selected={selectedAreas.includes(a.key)} onToggle={() => toggleArea(a.key)} />
          ))}
        </View>
        {areasChanged && (
          <Button title="Save changes" onPress={saveAreas} loading={savingAreas} style={{ marginTop: 12 }} />
        )}
      </Card>

      {/* Region — decides which country's crisis helpline shows on Support,
          the Journal crisis card, and the always-on CrisisAccess button
          (lib/crisis.ts's REGION_HELPLINES). Used to be hardcoded to India
          regardless of who was actually using the app. */}
      <Card style={{ marginBottom: 12 }}>
        <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 10 }}>Region</Text>
        <Text variant="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          Decides which crisis helpline we show you.
        </Text>
        <View style={{ gap: 8 }}>
          {REGIONS.map((r) => (
            <RegionRow key={r.code} region={r} selected={region === r.code} onSelect={() => setRegionState({ region: r.code })} />
          ))}
        </View>
      </Card>

      {/* Quick Hide — off by default (an accidental shake shouldn't ever
          surprise someone with this). When on, shaking the phone instantly
          covers the app with a plain decoy Notes screen (no Équilibre
          branding at all); triple-tap the decoy to come back. */}
      <Card style={{ marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: palette.text }}>Quick Hide</Text>
            <Text variant="muted" style={{ fontSize: 12, marginTop: 4 }}>
              Shake your phone to instantly hide Équilibre behind a plain decoy screen. Triple-tap the decoy to come back.
            </Text>
          </View>
          <Switch value={camouflageEnabled} onValueChange={onToggleCamouflage} />
        </View>
      </Card>

      {/* PIN Lock + Decoy PIN — off by default. A real vault would need every
          screen to respect decoy mode; this covers Journal and Community
          only (the two most sensitive). See lib/appLock.ts's header comment
          for the honest scope. */}
      <Card style={{ marginBottom: 12 }}>
        <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 4 }}>PIN Lock</Text>
        <Text variant="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          {appLockEnabled
            ? decoyPinSet
              ? 'PIN lock is on, with a decoy PIN set.'
              : 'PIN lock is on. No decoy PIN set.'
            : 'Require a PIN to open Équilibre, with an optional decoy PIN that shows a blank Journal and Community instead of your real ones.'}
        </Text>
        {appLockEnabled ? (
          <Button title="Turn off PIN lock" variant="ghost" danger onPress={turnOffAppLock} />
        ) : (
          <Button title="Set up PIN lock" variant="ghost" onPress={setupAppLock} />
        )}
      </Card>

      {/* Two-factor authentication — Supabase's own MFA (TOTP), not custom
          infra. See lib/mfa.ts for the enroll/challenge flow and
          app/auth/mfa-challenge.tsx for where a signed-in-but-unverified
          session gets routed until a code is entered. */}
      <Card style={{ marginBottom: 12 }}>
        <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 4 }}>Two-factor authentication</Text>
        <Text variant="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          {mfaEnabled
            ? "On — you'll need a code from your authenticator app to sign in."
            : 'Require a code from an authenticator app (like Google Authenticator or Authy) in addition to your password.'}
        </Text>
        {mfaPending ? (
          <View style={{ backgroundColor: palette.surfaceAlt, borderRadius: 12, padding: 12, marginBottom: 10 }}>
            <Text variant="muted" style={{ fontSize: 12, marginBottom: 6 }}>
              In your authenticator app, add a new account and enter this key manually:
            </Text>
            <Text style={{ fontWeight: '700', color: palette.text, fontSize: 15, letterSpacing: 1, textAlign: 'center', marginBottom: 10 }}>
              {mfaPending.secret}
            </Text>
            <Button title="I've added it — enter code" size="sm" onPress={confirmMfaCode} />
            <Button title="Cancel" variant="ghost" size="sm" onPress={() => setMfaPending(null)} style={{ marginTop: 6 }} />
          </View>
        ) : mfaEnabled ? (
          <Button title="Turn off two-factor authentication" variant="ghost" danger onPress={turnOffMfa} />
        ) : (
          <Button title="Set up two-factor authentication" variant="ghost" onPress={startMfaEnroll} />
        )}
      </Card>

      {/* Theme (dark mode + purchasable Sunset/Midnight) lives on the You
          tab, where it can sit next to the reward-shop ownership state that
          gates Sunset/Midnight — this used to be duplicated here as a
          simple on/off toggle, which just meant two controls for the same
          setting in two different places. */}
      <Button title="Theme" variant="ghost" onPress={() => router.push('/tabs/profile')} />

      {/* Weekly PDF */}
      <Card style={{ marginBottom: 12 }}>
        <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 6 }}>Weekly reflection</Text>
        <Text variant="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          A warm summary of your week as a PDF. Your journal is never included.
        </Text>
        <Button title="Export weekly PDF" onPress={onExport} loading={exporting} />
      </Card>

      {/* More screens */}
      <Text variant="label" style={{ marginTop: 8, marginBottom: 10 }}>More</Text>
      <Button title="🏅 Badges" variant="ghost" onPress={() => router.push('/badges')} />
      <Button title="📖 Wisdom & quotes" variant="ghost" onPress={() => router.push('/quotes')} />
      <Button title="✨ How Équilibre works" variant="ghost" onPress={() => router.push('/tour')} />
      <Button title="About Équilibre" variant="ghost" onPress={() => router.push('/about')} />
      <Button title="Privacy Policy" variant="ghost" onPress={() => router.push('/privacy')} />
      <Button title="Terms of Service" variant="ghost" onPress={() => router.push('/terms')} />

      {/* Logout */}
      <Button title="Sign out" variant="ghost" onPress={onLogout} style={{ marginTop: 20 }} />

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
    </ScreenEnter>
  );
}

// FocusAreaRow / RegionRow — extracted out of their respective .map() calls
// above so each row gets its own usePressScale() instance (a single shared
// scale value would animate every row in the list together on any one tap).
function FocusAreaRow({ area, selected, onToggle }: { area: typeof AREAS[number]; selected: boolean; onToggle: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onToggle}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="checkbox"
      accessibilityLabel={area.label}
      accessibilityState={{ checked: selected }}
    >
      <Animated.View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 12,
          backgroundColor: selected ? palette.surfaceAlt : 'transparent',
          borderWidth: 1.5, borderColor: selected ? palette.accent : palette.border,
          borderRadius: 14, padding: 12,
          transform: [{ scale }],
        }}
      >
        <View style={{
          width: 22, height: 22, borderRadius: 7, borderWidth: 1.5,
          borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
          backgroundColor: selected ? palette.accent : 'transparent',
        }}>
          {selected && <Icon name="check-sm" size={12} color="#fff" strokeWidth={2.2} />}
        </View>
        <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: area.color, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={area.icon} size={14} color="#fff" />
        </View>
        <Text style={{ fontSize: 13.5, color: palette.text, flex: 1 }}>{area.label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function RegionRow({ region, selected, onSelect }: { region: typeof REGIONS[number]; selected: boolean; onSelect: () => void }) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onSelect}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="radio"
      accessibilityLabel={region.label}
      accessibilityState={{ checked: selected }}
    >
      <Animated.View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 12,
          backgroundColor: selected ? palette.surfaceAlt : 'transparent',
          borderWidth: 1.5, borderColor: selected ? palette.accent : palette.border,
          borderRadius: 14, padding: 12,
          transform: [{ scale }],
        }}
      >
        <View style={{
          width: 22, height: 22, borderRadius: 11, borderWidth: 1.5,
          borderColor: palette.accent, alignItems: 'center', justifyContent: 'center',
          backgroundColor: selected ? palette.accent : 'transparent',
        }}>
          {selected && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#fff' }} />}
        </View>
        <Text style={{ fontSize: 13.5, color: palette.text, flex: 1 }}>{region.label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
