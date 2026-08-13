// ============================================================================
// app/family.tsx — parent dashboard (adult) OR guardian view (child).
// ----------------------------------------------------------------------------
// Branches on account type:
//   ADULT  -> generate guardian codes, see connected dependents (only the data
//             each child chose to share), and view a shared child's last known
//             location if — and only if — that child enabled location sharing.
//   MINOR  -> see who their guardian is and control exactly what is shared via
//             consent toggles. A private (independent) minor sees a short note
//             that no one is linked.
//
// Location is opt-in and off by default. The child's toggle here is the single
// source of truth; flipping it off immediately cuts guardian access (RLS).
// ============================================================================

import React, { useCallback, useState } from 'react';
import { ScrollView, View, StyleSheet, Pressable, ActivityIndicator, Animated } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Button, Input, BackButton, Mini, Switch, usePressScale } from '../lib/ui';
import { Icon } from '../lib/icons';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import { useProfile } from '../lib/useProfile';
import {
  generateCode, listDependents, getChildLocation, Dependent,
  getMyGuardianLink, updateConsent, GuardianLink, setParentalSettings,
  redeemGuardianCode, unlinkGuardian,
} from '../lib/family';
import { apiPost } from '../lib/api';
import { ScreenEnter } from '../lib/ScreenEnter';

function fmtBedtime(t: string | null): string {
  if (!t) return 'Not set';
  const [h, m] = t.split(':');
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${m} ${ampm}`;
}

// Shared shape for the `show` prop both sub-components take — AdultDashboard
// and ChildView each used to own a separate useFeedback() instance and
// render their own <Feedback/> inside this screen's single shared
// ScrollView. Feedback's position:'absolute' needs the actual screen as its
// positioning context, not the ScrollView's own scrolling content, so
// nesting it (twice, in two different components) inside the ScrollView
// meant a toast could render off-screen above whatever was actually
// visible. Lifting useFeedback() up here and rendering the one Feedback as
// a sibling of the ScrollView fixes both call sites at once.
type ShowFn = (message: string, kind?: 'success' | 'error' | 'info') => void;

export default function Family() {
  const { palette } = useTheme();
  const { profile } = useProfile();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const isAdult = profile?.accountType === 'adult';

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap} keyboardDismissMode="on-drag">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <BackButton onPress={() => router.back()} />
        <Text variant="title">Family</Text>
      </View>
      {isAdult ? <AdultDashboard show={show} /> : <ChildView show={show} linkMode={profile?.linkMode ?? null} />}
      </ScrollView>
    </ScreenEnter>
  );
}

// ---------------------------------------------------------------------------
// ADULT
// ---------------------------------------------------------------------------
function AdultDashboard({ show }: { show: ShowFn }) {
  const { palette } = useTheme();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const [label, setLabel] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [deps, setDeps] = useState<Dependent[]>([]);
  const [locs, setLocs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setDeps(await listDependents());
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Same underlying delete as the child's own unlink — either side can end
  // the relationship (links_child_or_guardian_delete RLS policy). A
  // guardian removing a dependent stops seeing anything about them going
  // forward; reconnecting later needs a brand new code.
  function confirmRemove(d: Dependent) {
    confirm(
      `Remove ${d.displayName}?`,
      'You will no longer be connected, and this cannot be undone — reconnecting later needs a brand new code.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove', style: 'destructive', onPress: async () => {
            const ok = await unlinkGuardian(d.linkId);
            if (!ok) return show('Could not remove — try again', 'error');
            show('Removed', 'success');
            load();
          },
        },
      ],
    );
  }

  // No guard here used to mean a rapid double-tap fired two real
  // generateCode() calls before the first one's result ever came back —
  // each one a genuine, valid guardian code, silently wasted (7-day
  // expiry, single-use, so not a security issue, just an easy-to-hit
  // papercut with no feedback that it happened).
  async function gen() {
    if (generating) return;
    setGenerating(true);
    const res = await generateCode(label.trim());
    setGenerating(false);
    if (!res.ok) return show(res.error, 'error');
    setCode(res.code);
    show('Code generated', 'success');
  }

  async function viewLocation(childId: string) {
    const res = await getChildLocation(childId);
    if (!res.shared) {
      setLocs((m) => ({ ...m, [childId]: 'Not shared' }));
    } else {
      setLocs((m) => ({
        ...m,
        [childId]: `${res.lat!.toFixed(4)}, ${res.lng!.toFixed(4)} · ${new Date(res.capturedAt!).toLocaleTimeString()}`,
      }));
    }
  }

  function setScreenGoal(d: Dependent) {
    prompt('Screen-time goal', `Daily goal for ${d.displayName}, in minutes`, async (text) => {
      const mins = parseInt(text ?? '', 10);
      if (!Number.isFinite(mins) || mins <= 0) return show('Enter a number of minutes greater than 0', 'error');
      const ok = await setParentalSettings(d.linkId, { screen_goal_minutes: mins });
      if (!ok) return show('Could not update', 'error');
      show('Updated', 'success');
      load();
    }, 'plain-text', d.screenGoalMinutes ? String(d.screenGoalMinutes) : '');
  }

  function setBedtime(d: Dependent) {
    prompt('Bedtime', `24-hour time (e.g. 22:30) for ${d.displayName}`, async (text) => {
      const t = (text ?? '').trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return show('Use HH:MM, e.g. 22:30', 'error');
      const ok = await setParentalSettings(d.linkId, { bedtime: `${t}:00` });
      if (!ok) return show('Could not update', 'error');
      show('Updated', 'success');
      load();
    }, 'plain-text', d.bedtime ? d.bedtime.slice(0, 5) : '');
  }

  async function toggleDeepFocus(d: Dependent, value: boolean) {
    const ok = await setParentalSettings(d.linkId, { require_deep_focus_daily: value });
    if (!ok) return show('Could not update', 'error');
    setDeps((prev) => prev.map((x) => (x.linkId === d.linkId ? { ...x, requireDeepFocusDaily: value } : x)));
  }

  return (
    <>
      <Prompt />
      <Confirm />
      <Text variant="muted" style={{ marginBottom: 16 }}>
        Connect with a young person and see only what they choose to share.
      </Text>

      {/* Generate code */}
      <Card>
        <Text variant="label" style={{ marginBottom: 8 }}>Generate a guardian code</Text>
        <Input placeholder="Nickname (e.g. Sam)" value={label} onChangeText={setLabel} />
        <Button title="Generate code" onPress={gen} loading={generating} style={{ marginTop: 8 }} />
        {code && (
          <View style={{ marginTop: 12, alignItems: 'center' }}>
            <Text style={{ fontSize: 26, fontWeight: '800', color: palette.accent, letterSpacing: 3 }}>{code}</Text>
            <Text variant="muted" style={{ fontSize: 12, marginTop: 4 }}>
              Share this with them. It expires in 7 days and can be used once.
            </Text>
          </View>
        )}
      </Card>

      {/* Connected accounts */}
      <Text variant="label" style={{ marginTop: 8, marginBottom: 10 }}>Connected accounts</Text>
      {loading ? (
        <ActivityIndicator color={palette.accent} style={{ marginVertical: 12 }} />
      ) : deps.length === 0 ? (
        <Text variant="muted">No one is linked yet. Generate a code to invite someone.</Text>
      ) : deps.map((d) => (
        <DependentRow
          key={d.linkId}
          d={d}
          locationText={locs[d.childId]}
          onViewLocation={() => viewLocation(d.childId)}
          onSetScreenGoal={() => setScreenGoal(d)}
          onSetBedtime={() => setBedtime(d)}
          onToggleDeepFocus={(v) => toggleDeepFocus(d, v)}
          onRemove={() => confirmRemove(d)}
        />
      ))}
    </>
  );
}

// DependentRow — extracted out of the deps.map() above so each row's four
// Pressables (view location, screen-time goal, bedtime, remove connection)
// get their own usePressScale() instances, independent of every other row
// in the list.
function DependentRow({
  d,
  locationText,
  onViewLocation,
  onSetScreenGoal,
  onSetBedtime,
  onToggleDeepFocus,
  onRemove,
}: {
  d: Dependent;
  locationText: string | undefined;
  onViewLocation: () => void;
  onSetScreenGoal: () => void;
  onSetBedtime: () => void;
  onToggleDeepFocus: (value: boolean) => void;
  onRemove: () => void;
}) {
  const { palette } = useTheme();
  const locationScale = usePressScale();
  const screenGoalScale = usePressScale();
  const bedtimeScale = usePressScale();
  const removeScale = usePressScale();

  return (
    <Card>
      <Text style={{ fontWeight: '700', color: palette.text }}>{d.displayName}</Text>
      <Text variant="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {d.shareStreak ? `Streak: ${d.streak ?? '—'} · ` : ''}
        {d.shareCheckins ? 'Check-ins shared · ' : ''}
        {d.shareLocation ? 'Location shared' : 'Location private'}
      </Text>
      {d.shareLocation && (
        <Pressable
          onPress={onViewLocation}
          onPressIn={locationScale.onPressIn}
          onPressOut={locationScale.onPressOut}
          accessibilityRole="button"
          accessibilityLabel={`View ${d.displayName}'s last location`}
          style={{ marginTop: 8 }}
        >
          <Animated.View style={{ transform: [{ scale: locationScale.scale }] }}>
            <Text style={{ color: palette.accent, fontWeight: '600' }}>
              {locationText ? `📍 ${locationText}` : 'View last location'}
            </Text>
          </Animated.View>
        </Pressable>
      )}
      {!d.shareStreak && !d.shareCheckins && !d.shareLocation && (
        <Text variant="muted" style={{ fontSize: 12, marginTop: 6, fontStyle: 'italic' }}>
          This person hasn't shared any data. That's their choice to make.
        </Text>
      )}

      <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: palette.border }}>
        <Text variant="label" style={{ marginBottom: 8 }}>Healthy limits</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ fontSize: 13, color: palette.text }}>Screen-time goal</Text>
          <Pressable
            onPress={onSetScreenGoal}
            onPressIn={screenGoalScale.onPressIn}
            onPressOut={screenGoalScale.onPressOut}
            accessibilityRole="button"
            accessibilityLabel={`${d.displayName}'s screen-time goal: ${d.screenGoalMinutes ? `${d.screenGoalMinutes} minutes` : 'not set'}`}
          >
            <Animated.View style={{ transform: [{ scale: screenGoalScale.scale }] }}>
              <Text style={{ color: palette.accent, fontWeight: '600', fontSize: 13 }}>
                {d.screenGoalMinutes ? `${d.screenGoalMinutes} min` : 'Not set'}
              </Text>
            </Animated.View>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ fontSize: 13, color: palette.text }}>Bedtime</Text>
          <Pressable
            onPress={onSetBedtime}
            onPressIn={bedtimeScale.onPressIn}
            onPressOut={bedtimeScale.onPressOut}
            accessibilityRole="button"
            accessibilityLabel={`${d.displayName}'s bedtime: ${fmtBedtime(d.bedtime)}`}
          >
            <Animated.View style={{ transform: [{ scale: bedtimeScale.scale }] }}>
              <Text style={{ color: palette.accent, fontWeight: '600', fontSize: 13 }}>{fmtBedtime(d.bedtime)}</Text>
            </Animated.View>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ fontSize: 13, color: palette.text }}>Require Deep Focus daily</Text>
          <Switch value={d.requireDeepFocusDaily} onValueChange={onToggleDeepFocus} />
        </View>
      </View>

      <Pressable
        onPress={onRemove}
        onPressIn={removeScale.onPressIn}
        onPressOut={removeScale.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={`Remove connection with ${d.displayName}`}
        style={{ marginTop: 12, alignSelf: 'flex-start' }}
      >
        <Animated.View style={{ transform: [{ scale: removeScale.scale }] }}>
          <Mini style={{ color: palette.accent, fontWeight: '700' }}>Remove connection</Mini>
        </Animated.View>
      </Pressable>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// CHILD
// ---------------------------------------------------------------------------
function ChildView({ show, linkMode }: { show: ShowFn; linkMode: 'linked' | 'independent' | null }) {
  const { palette } = useTheme();
  const { confirm, Confirm } = useConfirm();
  const [link, setLink] = useState<GuardianLink | null>(null);
  const [sharing, setSharing] = useState(false);
  const [retryCode, setRetryCode] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const load = useCallback(async () => {
    setLink(await getMyGuardianLink());
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function retryLink() {
    setRetrying(true);
    const res = await redeemGuardianCode(retryCode);
    setRetrying(false);
    if (!res.ok) return show(res.error, 'error');
    setRetryCode('');
    show('Linked!', 'success');
    load();
  }

  // Turning off all three share_* toggles only cuts data access — the link
  // itself (and the guardian seeing this account listed as connected) stays
  // until this actually deletes the row. Two-step confirm since it's
  // irreversible: reconnecting needs a brand new code from the guardian.
  function confirmUnlink() {
    if (!link) return;
    confirm(
      `Unlink from ${link.guardianName}?`,
      'They will no longer be able to see anything about your account, and this cannot be undone — reconnecting later needs a brand new code from them.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unlink', style: 'destructive', onPress: async () => {
            setUnlinking(true);
            const ok = await unlinkGuardian(link.linkId);
            setUnlinking(false);
            if (!ok) return show('Could not unlink — try again', 'error');
            show('Unlinked', 'success');
            load();
          },
        },
      ],
    );
  }

  async function toggle(field: 'share_streak' | 'share_checkins' | 'share_location', value: boolean) {
    if (!link) return;
    // For location, request device permission before enabling.
    if (field === 'share_location' && value) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        show('Location permission denied', 'error');
        return;
      }
      // Push one immediate location so the guardian sees something.
      try {
        const pos = await Location.getCurrentPositionAsync({});
        await apiPost('/api/location', {
          lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy,
        });
      } catch { /* non-fatal */ }
    }
    const ok = await updateConsent(link.linkId, { [field]: value } as any);
    if (!ok) return show('Could not update', 'error');
    setLink({ ...link, [field === 'share_streak' ? 'shareStreak' : field === 'share_checkins' ? 'shareCheckins' : 'shareLocation']: value });
    show('Updated', 'success');
  }

  if (linkMode === 'independent') {
    return (
      <Card style={{ marginTop: 12, alignItems: 'center', paddingVertical: 28 }}>
        <View style={{
          width: 48, height: 48, borderRadius: 24, backgroundColor: palette.surfaceAlt,
          alignItems: 'center', justifyContent: 'center', marginBottom: 14,
        }}>
          <Icon name="shield" size={22} color={palette.accent} />
        </View>
        <Text style={{ fontWeight: '700', color: palette.text, marginBottom: 6, textAlign: 'center' }}>Private account</Text>
        <Text variant="muted" style={{ textAlign: 'center', lineHeight: 19 }}>
          Your account is completely private. No guardian is linked, and no one can see your data.
        </Text>
        <Mini style={{ marginTop: 16, textAlign: 'center' }}>
          That covers your streak, check-ins, journal, and location — none of it is ever shared without a guardian link, and you never have to add one.
        </Mini>
      </Card>
    );
  }

  if (!link) {
    return (
      <Card style={{ marginTop: 12 }}>
        <Text variant="muted" style={{ marginBottom: 12 }}>
          No guardian is linked yet — if your code didn't work the first time, try again below.
        </Text>
        <Input
          placeholder="Guardian code (e.g. EQ7X2A)"
          value={retryCode}
          onChangeText={(t) => setRetryCode(t.toUpperCase())}
          autoCapitalize="characters"
          maxLength={10}
        />
        <Button title="Link with this code" onPress={retryLink} loading={retrying} style={{ marginTop: 10 }} />
      </Card>
    );
  }

  return (
    <>
      <Confirm />
      <Card variant="tint" style={{ borderColor: palette.accent, marginTop: 12 }}>
        <Text variant="label">Your guardian</Text>
        <Text style={{ fontSize: 18, fontWeight: '700', color: palette.text, marginTop: 4 }}>{link.guardianName}</Text>
      </Card>

      <Text variant="label" style={{ marginTop: 8, marginBottom: 10 }}>What you share</Text>
      <Text variant="muted" style={{ marginBottom: 12, fontSize: 12 }}>
        You're in control. Turn anything off at any time — your journal is always private and can never be shared.
      </Text>

      <ConsentRow label="Streak" desc="Your day count" value={link.shareStreak} onChange={(v) => toggle('share_streak', v)} />
      <ConsentRow label="Check-ins" desc="Your mood check-ins" value={link.shareCheckins} onChange={(v) => toggle('share_checkins', v)} />
      <ConsentRow label="Location" desc="Your current location" value={link.shareLocation} onChange={(v) => toggle('share_location', v)} />

      {(link.screenGoalMinutes || link.bedtime || link.requireDeepFocusDaily) && (
        <>
          <Text variant="label" style={{ marginTop: 16, marginBottom: 10 }}>Set by your guardian</Text>
          <Card>
            {link.screenGoalMinutes != null && (
              <Text style={{ fontSize: 13, color: palette.text, marginBottom: 4 }}>Screen-time goal: {link.screenGoalMinutes} min/day</Text>
            )}
            {link.bedtime && (
              <Text style={{ fontSize: 13, color: palette.text, marginBottom: 4 }}>Bedtime: {fmtBedtime(link.bedtime)}</Text>
            )}
            {link.requireDeepFocusDaily && (
              <Text style={{ fontSize: 13, color: palette.text }}>Deep Focus is required once a day</Text>
            )}
          </Card>
        </>
      )}

      <Text variant="label" style={{ marginTop: 24, marginBottom: 10 }}>Danger zone</Text>
      <Button title="Unlink from your guardian" variant="ghost" danger onPress={confirmUnlink} loading={unlinking} />
    </>
  );
}

function ConsentRow({ label, desc, value, onChange }: {
  label: string; desc: string; value: boolean; onChange: (v: boolean) => void;
}) {
  const { palette } = useTheme();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: palette.text }}>{label}</Text>
        <Text variant="muted" style={{ fontSize: 12 }}>{desc}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} />
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
