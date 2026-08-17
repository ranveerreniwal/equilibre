// ============================================================================
// app/tabs/profile.tsx — You (ORIGINAL.html #s-profile). Profile header, dark
// mode, parental controls (routes to the real Family screen — see note
// below), level/XP, premium banner, stats, badges summary, rewards shop,
// entry points to Journal/Pet/Family, sign out / reset.
//
// ORIGINAL.html's #s-parental is a simplified local-PIN mockup; this app
// already has a real guardian-linked Family system (lib/family.ts) that
// covers the same ground properly, so "Parental controls" routes there
// instead of duplicating a parallel, weaker mechanism.
//
// Petals are a real currency (migration 0008): earned 1:1 alongside XP,
// spent independently via purchase_item_petals — so buying things here never
// touches your level, matching ORIGINAL.html.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet, Animated } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, StatBox, Avatar, Switch, usePressScale } from '../../lib/ui';
import { Icon } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { usePrompt } from '../../lib/usePrompt';
import { useConfirm } from '../../lib/useConfirm';
import { useProfile } from '../../lib/useProfile';
import { logout, deleteMyAccount } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { BADGES, isEarned } from '../../lib/badges';
import { loadFullBadgeStats } from '../../lib/badgeStats';
import { getPersonalRecords } from '../../lib/actions';
import { ACCESSORIES, getInventory, purchase } from '../../lib/pet';
import { REWARDS, isStackableReward } from '../../lib/rewards';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  TOBACCO_KEY, ALCOHOL_KEY, STUDY_KEY, SCREEN_KEY, MIND_KEY,
  MYGOALS_KEY, MY_AFFIRMATIONS_KEY, BALANCE_HISTORY_KEY,
  TONE_KEY, DEFAULT_TONE, Tone,
} from '../../lib/trackers';
import { levelProgress } from '../../lib/xp';
import { setAiConsent } from '../../lib/aiConsent';
import { setNotifsEnabled, requestNotifPermission, reconcileNotifsEnabled, getNotifPermissionStatus } from '../../lib/notifications';
import { getHealthSyncState, enableHealthSync, disableHealthSync, healthSyncAvailable } from '../../lib/healthSync';
import { getDoomscrollEnabled, setDoomscrollEnabled } from '../../lib/doomscroll';
import { useLocalState, sanitizeName } from '../../lib/localStore';
import { ScreenEnter } from '../../lib/ScreenEnter';

// All four themes are free — no Petals, no unlocking.
const THEME_OPTIONS: { mode: 'light' | 'dark' | 'sunset' | 'midnight'; label: string }[] = [
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
  { mode: 'sunset', label: 'Sunset' },
  { mode: 'midnight', label: 'Midnight' },
];

const TONE_OPTIONS: { tone: Tone; label: string; sub: string }[] = [
  { tone: 'gentle', label: 'Gentle', sub: 'Warm, encouraging, no pressure' },
  { tone: 'direct', label: 'Direct', sub: 'Straightforward, no-nonsense' },
];

// Challenges moved server-side (migrations 0015-0017) — no longer part of
// the local-storage reset list.
//
// M26: this used to silently omit several other local-only keys. Reviewed
// each rather than just adding everything — MYGOALS_KEY, MY_AFFIRMATIONS_KEY,
// and BALANCE_HISTORY_KEY are genuine trackers/logs like the original five
// (and BALANCE_HISTORY_KEY specifically becomes stale/nonsensical once the
// trackers it's derived from reset), so they're included now. Deliberately
// NOT included, because they're settings/account state rather than trackers
// and resetting them here would be a surprising side effect of "reset my
// tobacco/mood logs": SUPPORT_CONTACTS_KEY (a user's trusted contacts —
// safety-relevant, shouldn't vanish from an unrelated reset), PREMIUM_KEY
// (plan status), BADGES_KEY (an earned badge flag), PDF_PREFS_KEY and
// TONE_KEY (preferences), ONBOARDING_CONTEXT_KEY (profile context, not a log).
const LOCAL_KEYS = [
  TOBACCO_KEY, ALCOHOL_KEY, STUDY_KEY, SCREEN_KEY, MIND_KEY,
  MYGOALS_KEY, MY_AFFIRMATIONS_KEY, BALANCE_HISTORY_KEY,
];

function levelInfo(xp: number) {
  const { level, into, span, maxed } = levelProgress(xp);
  return { level, pct: (into / span) * 100, toNext: span - into, maxed };
}

export default function ProfileScreen() {
  const { palette, mode, setMode } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const { profile, refresh } = useProfile();
  const editNameScale = usePressScale();
  const [badgeCount, setBadgeCount] = useState(0);
  const [checkinCount, setCheckinCount] = useState(0);
  const [longestStreak, setLongestStreak] = useState(0);
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [notifsEnabled, setNotifsEnabledState] = useState(false);
  const [doomscrollEnabled, setDoomscrollEnabledState] = useState(false);
  const [healthSyncEnabled, setHealthSyncEnabledState] = useState(false);
  const [aiConsentEnabled, setAiConsentEnabled] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toneState, setToneState] = useLocalState(TONE_KEY, DEFAULT_TONE);

  const load = useCallback(async () => {
    const stats = await loadFullBadgeStats();
    setBadgeCount(BADGES.filter((b) => isEarned(b, stats)).length);
    setCheckinCount(stats.checkins);
    setInventory(await getInventory());
    setNotifsEnabledState(await reconcileNotifsEnabled());
    setDoomscrollEnabledState(await getDoomscrollEnabled());
    setHealthSyncEnabledState((await getHealthSyncState()).enabled);
    // Longest ever, not the current run — a streak that broke yesterday
    // still deserves to be shown here, not reset to 0 alongside it.
    setLongestStreak((await getPersonalRecords()).longestStreakEver);
  }, []);
  useFocusEffect(useCallback(() => { refresh(); load(); }, [refresh, load]));

  // 0055: reflects the server's own record (profile.aiDataConsent), not
  // local device storage — this toggle used to seed itself from
  // getAiConsent() (a local-only cache meant just for "have we already
  // asked" bookkeeping), which could silently disagree with the value the
  // AI-backed routes actually check server-side, e.g. after a reinstall or
  // on a second device. profile is the one source of truth now.
  useEffect(() => {
    if (profile) setAiConsentEnabled(!!profile.aiDataConsent);
  }, [profile?.aiDataConsent]);

  // A contextual explanation before the OS permission dialog — shown only
  // when the OS hasn't already decided (so re-toggling something already
  // granted never re-prompts with an explanation nobody needs anymore).
  // Priming before the system dialog is well-documented to lift opt-in
  // versus asking cold, since the user isn't deciding blind.
  async function onToggleNotifs(next: boolean) {
    if (!next) {
      await setNotifsEnabled(false);
      setNotifsEnabledState(false);
      return;
    }
    const alreadyDecided = (await getNotifPermissionStatus()) !== 'undetermined';
    if (alreadyDecided) {
      await finishEnablingNotifs();
      return;
    }
    confirm(
      'Turn on reminders?',
      "You'll get a gentle nudge around 8pm, only on days you haven't checked in yet — never at night. Turn it off anytime.",
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Turn on', onPress: finishEnablingNotifs },
      ],
    );
  }

  async function finishEnablingNotifs() {
    const granted = await requestNotifPermission();
    if (!granted) {
      show('Enable notifications for Équilibre in iOS Settings first', 'error');
      return;
    }
    await setNotifsEnabled(true);
    setNotifsEnabledState(true);
  }

  // Separate toggle and separate permission-priming copy from Reminders
  // above on purpose — Reminders explicitly promises "never at night," and
  // this is the one nudge in the app that's specifically ABOUT being up
  // late, so folding it into the same switch would make that promise false.
  async function onToggleDoomscroll(next: boolean) {
    if (!next) {
      await setDoomscrollEnabled(false);
      setDoomscrollEnabledState(false);
      return;
    }
    const alreadyDecided = (await getNotifPermissionStatus()) !== 'undetermined';
    if (alreadyDecided) {
      await finishEnablingDoomscroll();
      return;
    }
    confirm(
      'Turn on late-night wind-down?',
      "If you've been in Équilibre a while after midnight, we'll gently suggest winding down — at most once a night. This only sees time spent in this app, not your phone overall.",
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Turn on', onPress: finishEnablingDoomscroll },
      ],
    );
  }

  async function finishEnablingDoomscroll() {
    const granted = await requestNotifPermission();
    if (!granted) {
      show('Enable notifications for Équilibre in iOS Settings first', 'error');
      return;
    }
    await setDoomscrollEnabled(true);
    setDoomscrollEnabledState(true);
  }

  // Health sync (beta-testing feature pass, Aug 2026) — off by default,
  // same explain-before-the-OS-dialog pattern as Reminders/wind-down
  // above, since this asks for a genuinely more sensitive OS permission
  // (Health/Fit data) than either of those.
  async function onToggleHealthSync(next: boolean) {
    if (!next) {
      await disableHealthSync();
      setHealthSyncEnabledState(false);
      return;
    }
    if (!healthSyncAvailable()) {
      return show('Not available on this device.', 'error');
    }
    confirm(
      'Sync Health data?',
      "Équilibre will read your outdoor time and sleep from Health to award XP automatically — read-only, never written back, and you can turn this off anytime.",
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Turn on', onPress: async () => {
            const res = await enableHealthSync();
            if (!res.ok) return show(res.error ?? 'Could not enable Health sync.', 'error');
            setHealthSyncEnabledState(true);
          },
        },
      ],
    );
  }

  // H1/H2: lets the earlier journal/reflection consent choice be revisited
  // at any time, not just decided once and locked in — the consent prompt
  // itself says "you can change this later in Profile."
  async function onToggleAiConsent(next: boolean) {
    const ok = await setAiConsent(next);
    if (!ok) { show('Could not save that — check your connection and try again.', 'error'); return; }
    setAiConsentEnabled(next);
    refresh();
  }

  const name = profile?.displayName ?? 'Friend';
  const xp = profile?.xp ?? 0;
  const { level, pct, toNext, maxed } = levelInfo(xp);

  const avatarEmoji = inventory['avatar_fox'] > 0 ? '🦊' : inventory['avatar_owl'] > 0 ? '🦉' : undefined;
  const hasGoldFrame = (inventory['gold_frame'] ?? 0) > 0;

  async function buy(itemKey: string, cost: number) {
    setBusyItem(itemKey);
    try {
      await purchase(itemKey, cost);
      show('Purchased!', 'success');
      await Promise.all([refresh(), load()]);
    } catch (e: any) {
      show(e?.message === 'INSUFFICIENT_PETALS' ? 'Not enough Petals yet' : 'Could not complete purchase', 'error');
    } finally {
      setBusyItem(null);
    }
  }

  function resetAppData() {
    confirm('Reset app data?', 'This clears all local trackers on this device — tobacco/alcohol/study/screen logs, your last mood + affirmation, your goals list, and your custom affirmations. Your account, XP, streak, challenges, trusted contacts, and preferences are untouched.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          await AsyncStorage.multiRemove(LOCAL_KEYS);
          show('Local app data reset', 'success');
        },
      },
    ]);
  }

  async function onSignOut() {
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

  // Re-entering the account's own password (rather than just typing a
  // confirmation phrase) means a stolen session token alone can no longer
  // delete the account — the server re-verifies this password fresh before
  // deleting anything.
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

  function editName() {
    prompt('Edit your name', 'Shown across the app — this is just for you.', async (text) => {
      const next = sanitizeName(text ?? '').slice(0, 24);
      if (!next) return show('Name cannot be empty', 'error');
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth?.user?.id;
      if (!uid) return;
      const { error } = await supabase.from('profiles').update({ display_name: next }).eq('id', uid);
      if (error) return show(error.message, 'error');
      show('Name updated', 'success');
      refresh();
    }, 'plain-text', name);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content (a long screen —
          a toast fired from something below the fold otherwise renders
          off-screen). Prompt/Confirm are unaffected — both use a real
          <Modal>. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <Prompt />
      <Confirm />
      <View style={styles.header}>
        <Avatar initial={name.charAt(0).toUpperCase()} emoji={avatarEmoji} goldFrame={hasGoldFrame} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 22, color: palette.text, flex: 1 }}>{name}</Text>
        <Pressable onPress={editName} onPressIn={editNameScale.onPressIn} onPressOut={editNameScale.onPressOut} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit name">
          <Animated.View style={{ transform: [{ scale: editNameScale.scale }] }}>
            <Icon name="pencil" size={18} color={palette.textMuted} />
          </Animated.View>
        </Pressable>
      </View>

      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <Icon name="clock-circle" size={20} color={palette.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Reminders</Text>
            <Mini>Gentle nudges to keep your streak going — never at night</Mini>
          </View>
        </View>
        <Switch value={notifsEnabled} onValueChange={onToggleNotifs} />
      </Card>

      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <Icon name="moon" size={20} color={palette.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Late-night wind-down</Text>
            <Mini>A gentle nudge if you're in the app a while after midnight</Mini>
          </View>
        </View>
        <Switch value={doomscrollEnabled} onValueChange={onToggleDoomscroll} />
      </Card>

      {healthSyncAvailable() && (
        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Icon name="heart" size={20} color={palette.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Health sync</Text>
              <Mini>Read-only outdoor time &amp; sleep from Health, XP awarded automatically</Mini>
            </View>
          </View>
          <Switch value={healthSyncEnabled} onValueChange={onToggleHealthSync} />
        </Card>
      )}

      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <Icon name="sparkle" size={20} color={palette.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>AI-generated reflections</Text>
            <Mini>Sends your journal/weekly summary to our AI provider (Groq) for a personal note. Off still gives you a real, non-AI version.</Mini>
          </View>
        </View>
        <Switch value={aiConsentEnabled} onValueChange={onToggleAiConsent} />
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Icon name="moon" size={20} color={palette.accent} />
          <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text }}>Theme</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {THEME_OPTIONS.map((t) => (
            <ThemeOptionPill key={t.mode} option={t} active={mode === t.mode} onPress={() => setMode(t.mode)} />
          ))}
        </View>
      </Card>

      <Card>
        <Text style={{ fontWeight: '700', fontSize: 13.5, color: palette.text, marginBottom: 8 }}>How should Équilibre talk to you?</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {TONE_OPTIONS.map((t) => (
            <ToneOptionPill key={t.tone} option={t} active={toneState.tone === t.tone} onPress={() => setToneState({ tone: t.tone })} />
          ))}
        </View>
      </Card>

      {/* paddingRight: same reason as the XP row below — this row sits right
          where the persistent crisis-access button rests on this screen's
          resting scroll position, and without clearance the button's own
          right edge/label sat directly under it. */}
      <Button title="Parental controls" icon="shield" variant="ghost" size="sm" onPress={() => router.push('/family')} style={{ marginBottom: 14, paddingRight: 48 }} />

      <Card variant="dark" style={{ alignItems: 'center' }}>
        <Text style={{ color: maxed ? colors.gold : palette.accent, fontSize: 11, fontFamily: typography.mono, textTransform: 'uppercase' }}>
          Level {level} · {maxed ? 'Max level reached' : 'Wellness explorer'}
        </Text>
        {/* paddingRight clears the persistent crisis-access button fixed at
            the screen's bottom-right — this is the last card on the screen,
            so without it the XP caption sits directly under the button. */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', width: '100%', marginTop: 6, paddingRight: 48 }}>
          <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 28, color: '#fff' }}>{xp.toLocaleString()}</Text>
          <Mini style={{ color: 'rgba(255,255,255,.6)' }}>
            {maxed ? 'XP · all 100 levels complete' : `XP · ${toNext.toLocaleString()} to level ${level + 1}`}
          </Mini>
        </View>
        <View style={{ height: 8, backgroundColor: 'rgba(255,255,255,.18)', borderRadius: 8, width: '100%', marginTop: 8, overflow: 'hidden' }}>
          <View style={{ width: maxed ? '100%' : `${pct}%`, height: '100%', backgroundColor: maxed ? colors.gold : palette.accent, borderRadius: 8 }} />
        </View>
      </Card>

      {/* "Go Premium" upsell hidden while payments are on hold — every
          premium feature is free for now. app/premium.tsx and PREMIUM_KEY
          are untouched, so this can come back by re-adding this banner. */}

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
        <StatBox label="Longest streak" value={longestStreak} sub="days" />
        <StatBox label="Check-ins" value={checkinCount} sub="total" />
        <StatBox label="Badges" value={badgeCount} sub={`of ${BADGES.length}`} />
      </View>

      <SectionLabel>Achievement badges</SectionLabel>
      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Mini>{badgeCount} of {BADGES.length} earned</Mini>
        <Button title="See all badges" variant="ghost" size="sm" fullWidth={false} onPress={() => router.push('/badges')} />
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionLabel style={{ marginBottom: 0 }}>Unlock with Petals</SectionLabel>
        <Mini style={{ marginTop: 20 }}>🌸 {profile?.petals ?? 0}</Mini>
      </View>
      <Card>
        {ACCESSORIES.map((a) => {
          const owned = (inventory[a.key] ?? 0) > 0;
          return (
            <View key={a.key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: palette.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={{ fontSize: 22 }}>{a.glyph}</Text>
                <Text style={{ fontWeight: '600', fontSize: 13.5, color: palette.text }}>{a.label}</Text>
              </View>
              {owned ? (
                <Mini style={{ color: palette.good }}>Owned</Mini>
              ) : (
                <Button title={`🌸 ${a.cost}`} variant="ghost" size="sm" fullWidth={false} loading={busyItem === a.key} onPress={() => buy(a.key, a.cost)} />
              )}
            </View>
          );
        })}
      </Card>

      <SectionLabel>Rewards shop</SectionLabel>
      <Card>
        {REWARDS.map((r) => {
          const qty = inventory[r.key] ?? 0;
          const owned = qty > 0;
          const stackable = isStackableReward(r.kind);
          return (
            <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: palette.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 10 }}>
                <Text style={{ fontSize: 22 }}>{r.glyph}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '600', fontSize: 13.5, color: palette.text }}>{r.label}</Text>
                  {!!r.sub && <Mini style={{ marginTop: 1 }}>{r.sub}</Mini>}
                </View>
              </View>
              {stackable ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {owned && <Mini style={{ color: palette.good }}>×{qty}</Mini>}
                  <Button title={`🌸 ${r.cost}`} variant="ghost" size="sm" fullWidth={false} loading={busyItem === r.key} onPress={() => buy(r.key, r.cost)} />
                </View>
              ) : owned ? (
                <Mini style={{ color: palette.good }}>Owned</Mini>
              ) : (
                <Button title={`🌸 ${r.cost}`} variant="ghost" size="sm" fullWidth={false} loading={busyItem === r.key} onPress={() => buy(r.key, r.cost)} />
              )}
            </View>
          );
        })}
      </Card>

      <SectionLabel>More</SectionLabel>
      <Button title="Journal" variant="ghost" size="sm" onPress={() => router.push('/journal')} style={{ marginBottom: 8 }} />
      {/* Pets has its own tab (app/tabs/pets.tsx) — no entry point needed here. */}
      <Button title="Check-in partners" icon="community" variant="ghost" size="sm" onPress={() => router.push('/friends')} style={{ marginBottom: 8 }} />
      <Button title="Guilds" icon="shield" variant="ghost" size="sm" onPress={() => router.push('/guilds')} style={{ marginBottom: 8 }} />
      <Button title="Family" variant="ghost" size="sm" onPress={() => router.push('/family')} style={{ marginBottom: 8 }} />
      <Button title="Wisdom" variant="ghost" size="sm" onPress={() => router.push('/quotes')} style={{ marginBottom: 8 }} />
      <Button title="Support" icon="lifering" variant="ghost" size="sm" onPress={() => router.push('/support')} />

      <Button title="Reset app data" variant="ghost" size="sm" onPress={resetAppData} style={{ marginTop: 20 }} />
      <Button title="Sign out" variant="ghost" onPress={onSignOut} style={{ marginTop: 8 }} />

      <SectionLabel style={{ marginTop: 24 }}>Danger zone</SectionLabel>
      <Button
        title="Delete my account"
        variant="ghost"
        danger
        onPress={onDeleteAccount}
        loading={deleting}
        style={{ marginTop: 10 }}
      />
      <Mini style={{ marginTop: 6, textAlign: 'center' }}>
        Permanently deletes your account and everything tied to it. Cannot be undone.
      </Mini>
      </ScrollView>
    </ScreenEnter>
  );
}

// ThemeOptionPill / ToneOptionPill — extracted out of their respective
// .map() calls above so each pill gets its own usePressScale() instance (a
// single shared scale value would animate every pill together on any one
// tap). ToneOptionPill's flex:1 stays on the outer Pressable so the row's
// even split is unaffected — same reasoning as Button's fullWidth/web
// box-sizing comment in lib/ui.tsx.
function ThemeOptionPill({
  option,
  active,
  onPress,
}: {
  option: { mode: 'light' | 'dark' | 'sunset' | 'midnight'; label: string };
  active: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="radio"
      accessibilityLabel={option.label}
      accessibilityState={{ checked: active }}
    >
      <Animated.View
        style={{
          paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999,
          backgroundColor: active ? palette.accent : palette.surfaceAlt,
          transform: [{ scale }],
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? palette.accentInk : palette.accent }}>
          {option.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

function ToneOptionPill({
  option,
  active,
  onPress,
}: {
  option: { tone: Tone; label: string; sub: string };
  active: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="radio"
      accessibilityLabel={`${option.label}: ${option.sub}`}
      accessibilityState={{ checked: active }}
      style={{ flex: 1 }}
    >
      <Animated.View
        style={{
          paddingVertical: 10, paddingHorizontal: 10, borderRadius: 14,
          backgroundColor: active ? palette.accent : palette.surfaceAlt,
          transform: [{ scale }],
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: '700', color: active ? palette.accentInk : palette.text }}>{option.label}</Text>
        <Mini style={{ color: active ? palette.accentInk : palette.textMuted, marginTop: 2 }}>{option.sub}</Mini>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
});
