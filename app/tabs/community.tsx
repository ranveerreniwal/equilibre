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
import { View, StyleSheet, Pressable, ActivityIndicator, Animated } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '../../lib/ThemeProvider';
import { Text, Card, Button, Input, Mini, usePressScale } from '../../lib/ui';
import { Icon, IconName } from '../../lib/icons';
import { typography } from '../../lib/theme';
import { useFeedback } from '../../lib/useFeedback';
import { usePrompt } from '../../lib/usePrompt';
import { useConfirm } from '../../lib/useConfirm';
import { useProfile } from '../../lib/useProfile';
import { listFeed, createPost, createReply, deletePost, deleteReply, reportContent, toggleLike, PostRow, ReplyRow, XP, setCommunityAlias, getCommunityAliases } from '../../lib/actions';
import { moderateText, getModState, recordStrike, modBlockedRemainingMs, modFormatDuration } from '../../lib/moderation';
import { isDecoyMode } from '../../lib/decoyMode';
import { ScreenEnter } from '../../lib/ScreenEnter';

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
  const changeDisplayNameScale = usePressScale();

  const [feed, setFeed] = useState<PostRow[]>([]);
  // No loading state at all before this — a slow/failed initial load
  // rendered straight into the "No posts yet, be the first" empty state,
  // indistinguishable from a genuinely-empty feed for a new user hitting
  // network lag. `loading` covers only the first-ever fetch (never set
  // true again after), `refreshing` is pull-to-refresh only.
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  // Post ids with a like/unlike currently in flight — guards against a fast
  // double-tap firing two overlapping toggleLike() calls on the same post
  // (see onToggleLike's comment for what that race did before this).
  const [likeBusyIds, setLikeBusyIds] = useState<Set<string>>(new Set());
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
    // Decoy PIN / Vault (lib/decoyMode.ts): never fetch or show the real
    // feed — always render as an empty community instead. See that file's
    // header comment for what is and isn't covered by decoy mode.
    if (isDecoyMode()) {
      setFeed([]);
      return;
    }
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
    setLoading(false);
  }, [refresh, profile]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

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
    // Set synchronously, before the first await — passesModeration() below
    // is async, so there was previously a real gap between the first tap
    // and busy actually becoming true where a second fast tap could slip
    // through moderation and insert twice.
    if (busy || !body.trim() || composerDisabled) return;
    // Decoy mode: fake the same success path without ever actually posting.
    if (isDecoyMode()) {
      setBody('');
      show(`+${XP.community_post} XP`, 'success');
      return;
    }
    setBusy(true);
    if (!(await passesModeration(body))) { setBusy(false); return; }
    const res = await createPost(body.trim());
    setBusy(false);
    if (!res.ok) return show(res.error, 'error');
    setBody('');
    show(res.data.xpAwarded ? `+${XP.community_post} XP` : 'Posted', 'success');
    load();
  }

  async function reply(postId: string) {
    // Same double-submit gap as post() used to have — reply() previously had
    // no busy guard at all, so a fast double-tap fired createReply() twice
    // with identical text.
    if (replyBusy || !replyBody.trim() || composerDisabled) return;
    setReplyBusy(true);
    if (!(await passesModeration(replyBody))) { setReplyBusy(false); return; }
    const res = await createReply(postId, replyBody.trim());
    setReplyBusy(false);
    if (!res.ok) {
      show(res.error, 'error');
      // "This post was removed" specifically means the post is already
      // gone server-side — reload so it actually disappears from the local
      // feed instead of lingering as a dead end the user can keep retrying
      // a reply against.
      if (res.error === 'This post was removed.') load();
      return;
    }
    setReplyBody('');
    setReplyTo(null);
    load();
  }

  async function onToggleLike(postId: string) {
    // Re-entrancy guard: two fast taps on the same post used to both read
    // the post object from the render that was current when each Pressable
    // was created — the same stale likedByMe/likeCount for both. The second
    // call's insert/delete then hit post_likes' unique(post_id, user_id)
    // constraint, failed, and its rollback reset the count back to the
    // ORIGINAL pre-tap value — clobbering the first call's real, successful
    // change until the next reload. Blocking re-entry per-post, and reading
    // the current value from `feed` state (not a passed-in snapshot) at
    // call time, closes both the double-fire and the stale-read problem.
    if (likeBusyIds.has(postId)) return;
    const current = feed.find((p) => p.id === postId);
    if (!current) return;
    const wasLiked = current.likedByMe;
    const prevCount = current.likeCount;

    setLikeBusyIds((prev) => new Set(prev).add(postId));
    setFeed((prev) => prev.map((p) => (p.id === postId
      ? { ...p, likedByMe: !wasLiked, likeCount: p.likeCount + (wasLiked ? -1 : 1) }
      : p)));

    const res = await toggleLike(postId, wasLiked);
    if (!res.ok) {
      setFeed((prev) => prev.map((p) => (p.id === postId
        ? { ...p, likedByMe: wasLiked, likeCount: prevCount }
        : p)));
      show(res.error, 'error');
    }
    setLikeBusyIds((prev) => { const next = new Set(prev); next.delete(postId); return next; });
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
    // FlashList v2 has no contentContainerStyle (its own docs warn against
    // padding on the list's `style` prop — it can mess with recycling), so
    // the screen's edge padding lives here and on the footer instead. Item
    // spacing itself is unaffected — Card (lib/ui.tsx) already carries its
    // own marginBottom, that was never coming from contentContainerStyle.
    <View style={{ paddingTop: 60, paddingHorizontal: 20 }}>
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
            You're posting anonymously as <Text style={{ color: palette.accent, fontWeight: '700' }}>{myAliasName}</Text>. Be kind — everyone here is working on something.
          </Mini>
          <Pressable
            onPress={changeDisplayName}
            onPressIn={changeDisplayNameScale.onPressIn}
            onPressOut={changeDisplayNameScale.onPressOut}
            accessibilityRole="button"
            accessibilityLabel="Change display name"
          >
            <Animated.View style={{ marginTop: 8, transform: [{ scale: changeDisplayNameScale.scale }] }}>
              <Mini style={{ color: palette.accent, fontWeight: '700' }}>Change display name</Mini>
            </Animated.View>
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
    </View>
  );

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute', which needs the actual screen
          as its positioning context — it used to live inside listHeader,
          which scrolls away with the list's content. Liking/replying/
          reporting all fire from cards deep in the feed, so a toast from
          any of those rendered off-screen up near the header. Rendered as
          a sibling of the list here instead, it stays fixed to the
          real viewport regardless of scroll position. */}
      <Feedback />
      <FlashList
      style={{ backgroundColor: palette.bg }}
      data={feed}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={listHeader}
      refreshing={refreshing}
      onRefresh={onRefresh}
      ListEmptyComponent={
        loading ? (
          // The first-ever fetch, still in flight — without this, a slow
          // load rendered straight into "No posts yet," indistinguishable
          // from a genuinely-empty feed for a new user hitting network lag.
          <View style={{ alignItems: 'center', marginTop: 36 }}>
            <ActivityIndicator color={palette.accent} />
          </View>
        ) : (
          // Beta feedback: an empty anonymous feed can read as "nobody's here"
          // for a small cohort — matches the same icon+text empty-state
          // treatment already used for an empty Pets collection (app/tabs/
          // pets.tsx), giving this more presence than a muted footnote line.
          <View style={{ alignItems: 'center', marginTop: 36, paddingHorizontal: 24 }}>
            <Icon name="heart" size={30} color={palette.accent} />
            <Text style={{ color: palette.text, marginTop: 12, textAlign: 'center', fontWeight: '600' }}>
              No posts yet — be the first to share something kind.
            </Text>
            <Mini style={{ textAlign: 'center', marginTop: 6 }}>
              It's anonymous, and everyone here is working on something too.
            </Mini>
          </View>
        )
      }
      ListFooterComponent={
        feed.length > 0 ? (
          // paddingRight clears the persistent crisis-access button, fixed
          // bottom-right on every screen — same fix as mind.tsx's calming-
          // sounds caption (this one was still clipped, per a live device
          // check on the Community feed's empty-footer state). paddingBottom
          // replicates the old contentContainerStyle's screen-bottom padding
          // (FlashList v2 has no contentContainerStyle — see listHeader's
          // own comment above for why this moved here).
          <Mini style={{ textAlign: 'center', marginTop: 20, paddingRight: 50, paddingBottom: 110 }}>You're all caught up. Check back later for more.</Mini>
        ) : (
          <View style={{ paddingBottom: 110 }} />
        )
      }
      renderItem={({ item: p }) => (
        <View style={{ paddingHorizontal: 20 }}>
          <PostCard
            post={p}
            alias={nameFor(p.author_id)}
            isMine={!!profile && p.author_id === profile.id}
            composerDisabled={composerDisabled}
            replyOpen={replyTo === p.id}
            replyBody={replyBody}
            replyBusy={replyBusy}
            nameFor={nameFor}
            isReplyMine={(r) => !!profile && r.author_id === profile.id}
            onToggleLike={() => onToggleLike(p.id)}
            onToggleReply={() => { setReplyTo(replyTo === p.id ? null : p.id); setReplyBody(''); }}
            onChangeReplyBody={setReplyBody}
            onSubmitReply={() => reply(p.id)}
            onCancelReply={() => { setReplyTo(null); setReplyBody(''); }}
            onDeletePost={() => confirmDeletePost(p)}
            onReportPost={() => reportPost(p)}
            onDeleteReply={(r) => confirmDeleteReply(p, r)}
            onReportReply={(r) => reportReply(r)}
          />
        </View>
      )}
      />
    </ScreenEnter>
  );
}

// PostCard / ReplyItemRow — extracted out of the FlatList's inline renderItem
// (and its nested p.replies.map()) above so each button gets its own
// usePressScale() instance. renderItem was a plain arrow function assigned
// straight to a prop, not a real component — hooks can't be called inside
// that safely, so post/reply rendering now lives in real named components.
function PostCard({
  post,
  alias,
  isMine,
  composerDisabled,
  replyOpen,
  replyBody,
  replyBusy,
  nameFor,
  isReplyMine,
  onToggleLike,
  onToggleReply,
  onChangeReplyBody,
  onSubmitReply,
  onCancelReply,
  onDeletePost,
  onReportPost,
  onDeleteReply,
  onReportReply,
}: {
  post: PostRow;
  alias: { name: string; icon: IconName };
  isMine: boolean;
  composerDisabled: boolean;
  replyOpen: boolean;
  replyBody: string;
  replyBusy: boolean;
  nameFor: (id: string) => { name: string; icon: IconName };
  isReplyMine: (r: ReplyRow) => boolean;
  onToggleLike: () => void;
  onToggleReply: () => void;
  onChangeReplyBody: (text: string) => void;
  onSubmitReply: () => void;
  onCancelReply: () => void;
  onDeletePost: () => void;
  onReportPost: () => void;
  onDeleteReply: (r: ReplyRow) => void;
  onReportReply: (r: ReplyRow) => void;
}) {
  const { palette } = useTheme();
  const isLiked = post.likedByMe;
  const likeCount = post.likeCount;
  const likeScale = usePressScale();
  const replyToggleScale = usePressScale();
  const deleteOrReportScale = usePressScale();

  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
          <Icon name={alias.icon} size={14} color={palette.accent} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: palette.accent, flexShrink: 1 }} numberOfLines={1} ellipsizeMode="tail">{alias.name}</Text>
        </View>
        <Mini style={{ flexShrink: 0, marginLeft: 8 }}>{relativeTime(post.created_at)}</Mini>
      </View>
      <Text style={{ fontSize: 13.5, lineHeight: 20, color: palette.text }}>{post.body}</Text>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 8 }}>
        <Pressable
          onPress={onToggleLike}
          onPressIn={likeScale.onPressIn}
          onPressOut={likeScale.onPressOut}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={isLiked ? `Unlike, ${likeCount} likes` : `Like, ${likeCount} likes`}
          accessibilityState={{ selected: isLiked }}
        >
          <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, transform: [{ scale: likeScale.scale }] }}>
            <Icon name="heart" size={14} color={isLiked ? palette.accent : palette.textMuted} filled={isLiked} />
            <Mini color={isLiked ? palette.accent : undefined}>{likeCount}</Mini>
          </Animated.View>
        </Pressable>
        {!composerDisabled && (
          <Pressable
            onPress={onToggleReply}
            onPressIn={replyToggleScale.onPressIn}
            onPressOut={replyToggleScale.onPressOut}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Reply"
          >
            <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, transform: [{ scale: replyToggleScale.scale }] }}>
              <Icon name="chat" size={14} color={palette.textMuted} />
              <Mini>Reply</Mini>
            </Animated.View>
          </Pressable>
        )}
        {isMine ? (
          <Pressable
            onPress={onDeletePost}
            onPressIn={deleteOrReportScale.onPressIn}
            onPressOut={deleteOrReportScale.onPressOut}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Delete post"
            style={{ marginLeft: 'auto' }}
          >
            <Animated.View style={{ transform: [{ scale: deleteOrReportScale.scale }] }}>
              <Mini style={{ color: palette.accent, fontWeight: '700' }}>Delete</Mini>
            </Animated.View>
          </Pressable>
        ) : (
          <Pressable
            onPress={onReportPost}
            onPressIn={deleteOrReportScale.onPressIn}
            onPressOut={deleteOrReportScale.onPressOut}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Report post"
            style={{ marginLeft: 'auto' }}
          >
            <Animated.View style={{ transform: [{ scale: deleteOrReportScale.scale }] }}>
              <Mini>Report</Mini>
            </Animated.View>
          </Pressable>
        )}
      </View>

      {post.replies && post.replies.length > 0 && (
        <View style={{ marginTop: 10 }}>
          {post.replies.map((r) => (
            <ReplyItemRow
              key={r.id}
              reply={r}
              alias={nameFor(r.author_id)}
              isMine={isReplyMine(r)}
              onDelete={() => onDeleteReply(r)}
              onReport={() => onReportReply(r)}
            />
          ))}
        </View>
      )}

      {replyOpen && (
        <View style={{ marginTop: 10 }}>
          <Input placeholder="Write a kind reply…" value={replyBody} onChangeText={onChangeReplyBody} />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <Button title="Reply" size="sm" fullWidth={false} onPress={onSubmitReply} loading={replyBusy} style={{ flex: 1 }} />
            <Button title="Cancel" variant="ghost" size="sm" fullWidth={false} onPress={onCancelReply} style={{ flex: 1 }} />
          </View>
        </View>
      )}
    </Card>
  );
}

function ReplyItemRow({
  reply,
  alias,
  isMine,
  onDelete,
  onReport,
}: {
  reply: ReplyRow;
  alias: { name: string; icon: IconName };
  isMine: boolean;
  onDelete: () => void;
  onReport: () => void;
}) {
  const { palette } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale();
  return (
    <View style={{ backgroundColor: palette.surfaceAlt, borderRadius: 12, padding: 10, marginTop: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: palette.accent, flexShrink: 1 }} numberOfLines={1} ellipsizeMode="tail">{alias.name}</Text>
        {isMine ? (
          <Pressable onPress={onDelete} onPressIn={onPressIn} onPressOut={onPressOut} hitSlop={10} accessibilityRole="button" accessibilityLabel="Delete reply" style={{ marginLeft: 'auto', flexShrink: 0, paddingLeft: 8 }}>
            <Animated.View style={{ transform: [{ scale }] }}>
              <Mini style={{ color: palette.accent, fontWeight: '700' }}>Delete</Mini>
            </Animated.View>
          </Pressable>
        ) : (
          <Pressable onPress={onReport} onPressIn={onPressIn} onPressOut={onPressOut} hitSlop={10} accessibilityRole="button" accessibilityLabel="Report reply" style={{ marginLeft: 'auto', flexShrink: 0, paddingLeft: 8 }}>
            <Animated.View style={{ transform: [{ scale }] }}>
              <Mini>Report</Mini>
            </Animated.View>
          </Pressable>
        )}
      </View>
      <Text style={{ fontSize: 12.5, color: palette.text, marginTop: 2, lineHeight: 18 }}>{reply.body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banBanner: { borderRadius: 12, padding: 14, marginBottom: 12 },
});
