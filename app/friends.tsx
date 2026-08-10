// ============================================================================
// app/friends.tsx — real Équilibre-to-Équilibre friend connections, built on
// migration 0067. Deliberately the anti-leaderboard shape (see the
// gamification research report this follows up on): no ranking, just a
// plain "you checked in N times this week, they checked in M times" — a
// shared sense of showing up, never a competition or a peek at content.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Share } from 'react-native';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, BackButton } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors, typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import { Friend, generateInviteCode, redeemInviteCode, listFriends, removeFriend, weeklyCheckinCounts, WeeklyCheckinCounts } from '../lib/friends';
import { ScreenEnter } from '../lib/ScreenEnter';

function FriendRow({ friend, onRemove }: { friend: Friend; onRemove: () => void }) {
  const { palette } = useTheme();
  const [counts, setCounts] = useState<WeeklyCheckinCounts | null>(null);

  React.useEffect(() => {
    weeklyCheckinCounts(friend.friendId).then((res) => { if (res.ok) setCounts(res.data); });
  }, [friend.friendId]);

  return (
    <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: palette.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontWeight: '700', color: palette.text }}>{friend.displayName}</Text>
        <Button title="Remove" variant="ghost" size="sm" fullWidth={false} danger onPress={onRemove} />
      </View>
      {counts && (
        <View style={{ flexDirection: 'row', gap: 20, marginTop: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="check" size={14} color={colors.good} />
            <Mini>You: {counts.myCount} this week</Mini>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="check" size={14} color={palette.accent} />
            <Mini>{friend.displayName}: {counts.friendCount} this week</Mini>
          </View>
        </View>
      )}
    </View>
  );
}

export default function Friends() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setLoading(true);
    const res = await listFriends();
    if (res.ok) setFriends(res.data); else show(res.error, 'error');
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onInvite() {
    setGenerating(true);
    const res = await generateInviteCode();
    setGenerating(false);
    if (!res.ok) return show(res.error, 'error');
    const message = `Add me as a check-in partner on Équilibre — enter this code: ${res.data}`;
    try {
      await Share.share({ message });
    } catch {
      // Share sheet dismissed/unavailable — the code is still shown below, nothing lost.
    }
    show(`Your code: ${res.data} (valid 7 days)`, 'success');
  }

  function onEnterCode() {
    prompt('Enter a friend\'s code', 'Ask them for their invite code from this same screen.', async (text) => {
      const code = text?.trim();
      if (!code) return;
      const res = await redeemInviteCode(code);
      if (!res.ok) return show(res.error, 'error');
      show('Connected!', 'success');
      load();
    }, 'plain-text');
  }

  function onRemove(friend: Friend) {
    confirm(`Remove ${friend.displayName}?`, 'You can reconnect later with a new code.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          const res = await removeFriend(friend.friendId);
          if (!res.ok) return show(res.error, 'error');
          load();
        },
      },
    ]);
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      <Feedback />
      <Prompt />
      <Confirm />
      <ScrollView
        style={{ backgroundColor: palette.bg }}
        contentContainerStyle={styles.wrap}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(true)} tintColor={palette.accent} />}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}>
          <BackButton onPress={() => router.back()} />
          <Text variant="title">Check-in partners</Text>
        </View>
        <Text variant="muted" style={{ marginBottom: 20 }}>
          Connect with someone you trust to see each other's weekly check-in count — never what you wrote, just that you showed up.
        </Text>

        <Card variant="tint" style={{ marginBottom: 16 }}>
          <Mini style={{ marginBottom: 10 }}>Add a partner</Mini>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Share my code" size="sm" fullWidth={false} loading={generating} onPress={onInvite} style={{ flex: 1 }} />
            <Button title="Enter a code" variant="ghost" size="sm" fullWidth={false} onPress={onEnterCode} style={{ flex: 1 }} />
          </View>
        </Card>

        <SectionLabel>Your partners ({friends.length})</SectionLabel>
        <Card>
          {loading ? (
            <Mini>Loading…</Mini>
          ) : friends.length === 0 ? (
            <Mini>No check-in partners yet — share your code with someone you trust.</Mini>
          ) : (
            friends.map((f, i) => (
              <FriendRow key={f.friendId} friend={f} onRemove={() => onRemove(f)} />
            ))
          )}
        </Card>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
