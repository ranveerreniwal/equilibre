// ============================================================================
// app/tabs/community.tsx — Community (ORIGINAL.html #s-peer). Restyled to
// match ORIGINAL.html's anonymous, kind feed: pseudonym + relative time +
// message + like/reply row.
// ----------------------------------------------------------------------------
// Privacy note: posts/replies are stored with the real author_id (needed for
// moderation + the ban system), but every screen renders a PSEUDONYM derived
// deterministically from author_id — nobody's real display name is ever shown
// in the feed, matching ORIGINAL.html's anonymity model. Likes are real
// (migration 0022, post_likes table) — RLS only lets a user see their own
// like row; aggregate counts come from the post_like_counts() RPC, so the
// anonymity model extends to likes too (nobody can see who liked what).
// ============================================================================

import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, View, StyleSheet, Pressable } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, Button, Input, Mini } from '../../lib/ui';
import { Icon, IconName } from '../../lib/icons';
import { colors, typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { usePrompt } from '../../lib/usePrompt';
import { useConfirm } from '../../lib/useConfirm';
import { useProfile } from '../../lib/useProfile';
import { listFeed, createPost, createReply, deletePost, deleteReply, reportContent, toggleLike, PostRow, ReplyRow, XP, setCommunityAlias, getCommunityAliases } from '../../lib/actions';
import { moderateText, getModState, recordStrike, modBlockedRemainingMs, modFormatDuration } from '../../lib/moderation';

const PSEUDONYMS: { name: string; icon: IconName }[] = [
  { name: 'Night Owl', icon: 'owl' },
  { name: 'Calm Wave', icon: 'wave' },
  { name: 'Bright Star', icon: 'star' },
  { name: 'Quiet Fox', icon: 'moon' },
  { name: 'Gentle Rain', icon: 'globe' },
  { name: 'Kind Soul', icon: 'heart' },
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
function pseudonymFor(id: string) {
  return PSEUDONYMS[hashStr(id) % PSEUDONYMS.length];
}
function relativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export default function Community() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { prompt, Prompt } = usePrompt();
  const { confirm, Confirm } = useConfirm();
  const { profile, refresh } = useProfile();

  const [feed, setFeed] = useState<PostRow[]>([]);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [modBlockMs, setModBlockMs] = useState(0);
  const [aliases, setAliases] = useState<Record<string, string | null>>({});

  const banned = profile?.communityBanned ?? false;
  const modBlocked = modBlockMs > 0;
  const composerDisabled = banned || modBlocked;
  const myAliasName = (profile && aliases[profile.id]) || (profile ? pseudonymFor(profile.id).name : PSEUDONYMS[0].name);

  function nameFor(id: string): { name: string; icon: IconName } {
    const custom = aliases[id];
    const fallback = pseudonymFor(id);
    return custom ? { name: custom, icon: fallback.icon } : fallback;
  }

  const load = useCallback(async () => {
    const res = await listFeed();
    if (res.ok) {
      setFeed(res.data);
      const ids = res.data.flatMap((p) => [p.author_id, ...(p.replies ?? []).map((r) => r.author_id)]);
      if (profile) ids.push(profile.id);
      setAliases(await getCommunityAliases(ids));
    } else {
      show(res.error, 'error');
    }
    refresh();
    setModBlockMs(modBlockedRemainingMs(await getModState()));
  }, [refresh, profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function changeDisplayName() {
    prompt('Change display name', 'Anonymous, but yours — 2–24 characters', async (text) => {
      const name = (text ?? '').trim();
      if (name.length < 2 || name.length > 24) return show('2–24 characters', 'error');
      if (!(await passesModeration(name))) return;
      const res = await setCommunityAlias(name);
      if (!res.ok) return show(res.error, 'error');
      setAliases((prev) => (profile ? { ...prev, [profile.id]: name } : prev));
      show('Updated', 'success');
    }, 'plain-text', myAliasName);
  }

  // Returns true if the text is clean and safe to submit. If it isn't,
  // records a strike, updates the local block state, and — for a self-harm
  // match specifically — routes to Support instead of just refusing.
  async function passesModeration(text: string): Promise<boolean> {
    const { blocked, category } = moderateText(text);
    if (!blocked || !category) return true;

    const next = await recordStrike(category);
    setModBlockMs(modBlockedRemainingMs(next));

    if (category === 'selfharm') {
      show('That sounds heavy. Let\'s get you some support instead.', 'info');
      router.push('/support');
      return false;
    }
    const remaining = modBlockedRemainingMs(next);
    show(
      remaining > 0
        ? `That doesn't fit here. Posting is paused for ${modFormatDuration(remaining)}.`
        : 'That doesn\'t fit here — try rephrasing.',
      'error',
    );
    return false;
  }

  async function post() {
    if (!body.trim() || composerDisabled) return;
    if (!(await passesModeration(body))) return;
    setBusy(true);
    const res = await createPost(body.trim());
    setBusy(false);
    if (!res.ok) return show(res.error, 'error');
    setBody('');
    show(`+${XP.community_post} XP`, 'success');
    load();
  }

  async function reply(postId: string) {
    if (!replyBody.trim() || composerDisabled) return;
    if (!(await passesModeration(replyBody))) return;
    const res = await createReply(postId, replyBody.trim());
    if (!res.ok) return show(res.error, 'error');
    setReplyBody('');
    setReplyTo(null);
    load();
  }

  async function onToggleLike(post: PostRow) {
    // Optimistic, but reconciled from the server on the next load() —
    // toggleLike() is a real insert/delete against post_likes.
    setFeed((prev) => prev.map((p) => (p.id === post.id
      ? { ...p, likedByMe: !p.likedByMe, likeCount: p.likeCount + (p.likedByMe ? -1 : 1) }
      : p)));
    const res = await toggleLike(post.id, post.likedByMe);
    if (!res.ok) {
      // Roll back on failure.
      setFeed((prev) => prev.map((p) => (p.id === post.id
        ? { ...p, likedByMe: post.likedByMe, likeCount: post.likeCount }
        : p)));
      show(res.error, 'error');
    }
  }

  function confirmDeletePost(post: PostRow) {
    confirm('Delete this post?', 'This removes your post from the community feed for good.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          setFeed((prev) => prev.filter((p) => p.id !== post.id)); // optimistic
          const res = await deletePost(post.id);
          if (!res.ok) {
            setFeed((prev) => [post, ...prev].sort((a, b) => b.created_at.localeCompare(a.created_at))); // roll back
            return show(res.error, 'error');
          }
          show('Post deleted', 'success');
        },
      },
    ]);
  }

  function confirmDeleteReply(post: PostRow, reply: ReplyRow) {
    confirm('Delete this reply?', 'This removes your reply for good.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          setFeed((prev) => prev.map((p) => (p.id === post.id ? { ...p, replies: (p.replies ?? []).filter((r) => r.id !== reply.id) } : p))); // optimistic
          const res = await deleteReply(reply.id);
          if (!res.ok) {
            setFeed((prev) => prev.map((p) => (p.id === post.id ? { ...p, replies: [...(p.replies ?? []), reply] } : p))); // roll back
            return show(res.error, 'error');
          }
        },
      },
    ]);
  }

  function reportPost(post: PostRow) {
    confirm('Report this post?', 'Flags it for review — nothing happens to it immediately, and the poster isn\'t notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Report', style: 'destructive', onPress: async () => {
          const res = await reportContent('post', post.id);
          show(res.ok ? 'Reported — thanks for flagging it' : res.error, res.ok ? 'success' : 'error');
        },
      },
    ]);
  }

  function reportReply(reply: ReplyRow) {
    confirm('Report this reply?', 'Flags it for review — nothing happens to it immediately, and the poster isn\'t notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Report', style: 'destructive', onPress: async () => {
          const res = await reportContent('reply', reply.id);
          show(res.ok ? 'Reported — thanks for flagging it' : res.error, res.ok ? 'success' : 'error');
        },
      },
    ]);
  }

  const listHeader = (
    <>
      <Feedback />
      <Prompt />
      <Confirm />
      <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>Community</Text>
      <Mini style={{ marginTop: 2, marginBottom: 16 }}>Anonymous · kind · here for you</Mini>

      {banned ? (
        <View style={[styles.banBanner, { backgroundColor: palette.danger }]}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Posting suspended</Text>
          <Text style={{ color: '#fff', fontSize: 12, marginTop: 4 }}>
            {profile?.banReason ?? 'Your account is temporarily restricted from posting in the community.'}
          </Text>
        </View>
      ) : modBlocked ? (
        <View style={[styles.banBanner, { backgroundColor: palette.danger }]}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Posting paused</Text>
          <Text style={{ color: '#fff', fontSize: 12, marginTop: 4 }}>
            You can post again in {modFormatDuration(modBlockMs)}.
          </Text>
        </View>
      ) : (
        <Card variant="tint">
          <Mini style={{ lineHeight: 18 }}>
            You're posting anonymously as <Text style={{ color: colors.roseDeep, fontWeight: '700' }}>{myAliasName}</Text>. Be kind — everyone here is working on something.
          </Mini>
          <Pressable onPress={changeDisplayName} style={{ marginTop: 8 }}>
            <Mini style={{ color: colors.roseDeep, fontWeight: '700' }}>Change display name</Mini>
          </Pressable>
        </Card>
      )}

      <Input
        placeholder={composerDisabled ? 'Posting is disabled' : 'Share a win or ask for support…'}
        value={body}
        onChangeText={setBody}
        editable={!composerDisabled}
        multiline
        style={{ height: 60, textAlignVertical: 'top' }}
      />
      <Button title="Post to community" onPress={post} loading={busy} disabled={composerDisabled} style={{ marginBottom: 6 }} />
    </>
  );

  return (
    <FlatList
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.wrap}
      data={feed}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={
        <Mini style={{ textAlign: 'center', marginTop: 20 }}>No posts yet. Be the first to share something kind.</Mini>
      }
      ListFooterComponent={
        feed.length > 0 ? (
          <Mini style={{ textAlign: 'center', marginTop: 20 }}>You're all caught up. Check back later for more.</Mini>
        ) : null
      }
      renderItem={({ item: p }) => {
        const alias = nameFor(p.author_id);
        const isLiked = p.likedByMe;
        const likeCount = p.likeCount;
        return (
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                <Icon name={alias.icon} size={14} color={colors.roseDeep} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.roseDeep, flexShrink: 1 }} numberOfLines={1} ellipsizeMode="tail">{alias.name}</Text>
              </View>
              <Mini style={{ flexShrink: 0, marginLeft: 8 }}>{relativeTime(p.created_at)}</Mini>
            </View>
            <Text style={{ fontSize: 13.5, lineHeight: 20, color: palette.text }}>{p.body}</Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 8 }}>
              <Pressable onPress={() => onToggleLike(p)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Icon name="heart" size={14} color={isLiked ? colors.roseDeep : palette.textMuted} filled={isLiked} />
                <Mini color={isLiked ? colors.roseDeep : undefined}>{likeCount}</Mini>
              </Pressable>
              {!composerDisabled && (
                <Pressable onPress={() => { setReplyTo(replyTo === p.id ? null : p.id); setReplyBody(''); }} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Icon name="chat" size={14} color={palette.textMuted} />
                  <Mini>Reply</Mini>
                </Pressable>
              )}
              {profile && p.author_id === profile.id ? (
                <Pressable onPress={() => confirmDeletePost(p)} hitSlop={10} style={{ marginLeft: 'auto' }}>
                  <Mini style={{ color: colors.roseDeep, fontWeight: '700' }}>Delete</Mini>
                </Pressable>
              ) : (
                <Pressable onPress={() => reportPost(p)} hitSlop={10} style={{ marginLeft: 'auto' }}>
                  <Mini>Report</Mini>
                </Pressable>
              )}
            </View>

            {p.replies && p.replies.length > 0 && (
              <View style={{ marginTop: 10 }}>
                {p.replies.map((r) => {
                  const ralias = nameFor(r.author_id);
                  return (
                    <View key={r.id} style={{ backgroundColor: colors.blush, borderRadius: 12, padding: 10, marginTop: 6 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.roseDeep, flexShrink: 1 }} numberOfLines={1} ellipsizeMode="tail">{ralias.name}</Text>
                        {profile && r.author_id === profile.id ? (
                          <Pressable onPress={() => confirmDeleteReply(p, r)} hitSlop={10} style={{ marginLeft: 'auto', flexShrink: 0, paddingLeft: 8 }}>
                            <Mini style={{ color: colors.roseDeep, fontWeight: '700' }}>Delete</Mini>
                          </Pressable>
                        ) : (
                          <Pressable onPress={() => reportReply(r)} hitSlop={10} style={{ marginLeft: 'auto', flexShrink: 0, paddingLeft: 8 }}>
                            <Mini>Report</Mini>
                          </Pressable>
                        )}
                      </View>
                      <Text style={{ fontSize: 12.5, color: colors.ink, marginTop: 2, lineHeight: 18 }}>{r.body}</Text>
                    </View>
                  );
                })}
              </View>
            )}

            {replyTo === p.id && (
              <View style={{ marginTop: 10 }}>
                <Input placeholder="Write a kind reply…" value={replyBody} onChangeText={setReplyBody} />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <Button title="Reply" size="sm" onPress={() => reply(p.id)} style={{ flex: 1 }} />
                  <Button title="Cancel" variant="ghost" size="sm" onPress={() => { setReplyTo(null); setReplyBody(''); }} style={{ flex: 1 }} />
                </View>
              </View>
            )}
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  banBanner: { borderRadius: 12, padding: 14, marginBottom: 12 },
});
