// ============================================================================
// app/guilds.tsx — cooperative Guilds (task #321), built on migration 0085.
// Same anti-leaderboard shape as app/friends.tsx: guilds aren't ranked
// against each other and members aren't ranked within one — pooled XP/
// Petals is shown as one shared number everyone chipped into, and the
// roster is "who's here," not a scoreboard.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, SectionLabel, Mini, Button, BackButton } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { usePrompt } from '../lib/usePrompt';
import { useConfirm } from '../lib/useConfirm';
import {
  Guild, GuildRosterEntry, listGuilds, createGuild, joinGuild, leaveGuild,
  guildRoster, checkGuildMilestones,
} from '../lib/guilds';
import { ScreenEnter } from '../lib/ScreenEnter';

function StatPair({ xp, petals }: { xp: number; petals: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 20, marginTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="sparkle" size={14} color={colors.good} />
        <Mini>{xp.toLocaleString()} pooled XP</Mini>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="petal" size={14} color={colors.rose} />
        <Mini>{petals.toLocaleString()} pooled Petals</Mini>
      </View>
    </View>
  );
}

export default function Guilds() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const [guilds, setGuilds] = useState<Guild[] | null>(null);
  const [roster, setRoster] = useState<GuildRosterEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const mine = guilds?.find((g) => g.isMine) ?? null;
  const browsable = guilds?.filter((g) => !g.isMine) ?? [];

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setLoading(true);
    const res = await listGuilds();
    setGuilds(res);
    if (res?.find((g) => g.isMine)) {
      checkGuildMilestones();
    }
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  useFocusEffect(useCallback(() => {
    if (!mine) { setRoster([]); return; }
    guildRoster(mine.id).then((r) => setRoster(r ?? []));
  }, [mine?.id]));

  function onCreate() {
    prompt('Name your guild', 'A short, shared name — 2 to 24 characters.', async (text) => {
      const name = text?.trim();
      if (!name) return;
      setCreating(true);
      const res = await createGuild(name);
      setCreating(false);
      if (!res.ok) return show(res.error, 'error');
      show('Guild created!', 'success');
      load();
    }, 'plain-text');
  }

  async function onJoin(guild: Guild) {
    const res = await joinGuild(guild.id);
    if (!res.ok) return show(res.error, 'error');
    show(`Joined ${guild.emoji} ${guild.name}!`, 'success');
    load();
  }

  function onLeave() {
    if (!mine) return;
    confirm(`Leave ${mine.name}?`, "You'll stop contributing to its pool, and can join another guild anytime.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave', style: 'destructive', onPress: async () => {
          const res = await leaveGuild();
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
          <Text variant="title">Guilds</Text>
        </View>
        <Text variant="muted" style={{ marginBottom: 20 }}>
          Pool XP and Petals with a small group — one shared total everyone contributes to, never a ranking of who did more.
        </Text>

        {guilds === null && !loading && (
          <Card style={{ marginBottom: 16 }}>
            <Mini>Guilds aren't available yet — check back soon.</Mini>
          </Card>
        )}

        {mine ? (
          <Card variant="tint" style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontWeight: '700', fontSize: 16, color: palette.text }}>{mine.emoji} {mine.name}</Text>
              <Button title="Leave" variant="ghost" size="sm" fullWidth={false} danger onPress={onLeave} />
            </View>
            <Mini style={{ marginTop: 2 }}>{mine.memberCount}/8 members</Mini>
            <StatPair xp={mine.pooledXp} petals={mine.pooledPetals} />

            <SectionLabel style={{ marginTop: 16 }}>Who's here</SectionLabel>
            {roster.map((r) => (
              <View key={r.userId} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: palette.border }}>
                <Text style={{ color: palette.text }}>{r.displayName}</Text>
                <Mini>+{r.contributedXp.toLocaleString()} XP</Mini>
              </View>
            ))}
          </Card>
        ) : (
          <Card variant="tint" style={{ marginBottom: 16 }}>
            <Mini style={{ marginBottom: 10 }}>Not in a guild yet</Mini>
            <Button title="Create a guild" size="sm" fullWidth={false} loading={creating} onPress={onCreate} />
          </Card>
        )}

        {!mine && (
          <>
            <SectionLabel>Browse guilds ({browsable.length})</SectionLabel>
            <Card>
              {loading ? (
                <Mini>Loading…</Mini>
              ) : browsable.length === 0 ? (
                <Mini>No guilds yet — be the first to create one.</Mini>
              ) : (
                browsable.map((g) => (
                  <View key={g.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: palette.border }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ fontWeight: '700', color: palette.text }}>{g.emoji} {g.name}</Text>
                      <Button title="Join" size="sm" fullWidth={false} onPress={() => onJoin(g)} />
                    </View>
                    <Mini style={{ marginTop: 2 }}>{g.memberCount}/8 members</Mini>
                    <StatPair xp={g.pooledXp} petals={g.pooledPetals} />
                  </View>
                ))
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
});
