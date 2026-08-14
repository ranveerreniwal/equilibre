// ============================================================================
// lib/actions.ts — the app's write layer.
// ----------------------------------------------------------------------------
// Every mutation the UI performs goes through here so the pattern is consistent:
// insert content, then award XP via the server RPC (which is the ONLY way XP
// moves). Each function returns a typed {ok,error} result so screens can show
// calm feedback instead of throwing.
//
// XP amounts live here as named constants so the economy is defined in one
// place rather than scattered across screens.
// ============================================================================

import { supabase } from './supabase';
import { ReflectionPayload } from '../backend/lib/verificationTemplates';
import { recordXp, getKnownXp } from './levelUpBus';
import { track } from './analytics';

export const XP = {
  checkin: 10,
  mood: 5,
  breathing: 30,
  grounding: 10,
  win: 10,
  journal: 15,
  values: 15,
  letter: 25,
  community_post: 20,
  study_pomodoro: 15,
  study_deep_focus: 25,
  study_goal: 10,
} as const;

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

// Returns whether XP was ACTUALLY awarded, not just whether the call
// succeeded — award_xp_for_reason() has several silent no-op paths
// (cooldowns, the "already claimed this real row" check) that return the
// unchanged current XP rather than erroring, so "the RPC resolved without
// throwing" was never a safe proxy for "the user earned XP." See
// getKnownXp()'s comment in lib/levelUpBus.ts for the beta-testing finding
// that prompted this.
async function awardXp(delta: number, reason: string): Promise<boolean> {
  // Fire-and-check: if this fails we surface it, but the content is already
  // saved. XP is server-authoritative via the RPC from migration 0004.
  // `delta` here is kept only for the caller's own "+N XP" toast text (see
  // the XP const map above) — the server now determines the real amount
  // itself from `reason` alone (migration 0026's award_xp_for_reason),
  // closing a hole where a direct RPC call could request an arbitrary delta.
  const before = getKnownXp();
  const { data, error } = await supabase.rpc('award_xp_for_reason', { p_reason: reason });
  if (error) throw new Error(error.message);
  if (typeof data !== 'number') return false;
  const awarded = before === null || data > before;
  recordXp(data);
  return awarded;
}

// Letter-sealing awards XP as a separate step from the /api/letters POST
// (which creates the letter itself) — this used to be a bare
// supabase.rpc('award_xp', ...) inlined in two screens with the result
// discarded, unlike every other action here. Centralized so both call sites
// actually check for failure instead of showing "+25 XP" regardless.
export async function sealLetterXp(): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const xpAwarded = await awardXp(XP.letter, 'letter');
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Could not award XP for this letter.' };
  }
}

// Study's three real-activity moments (Pomodoro round, Deep Focus session,
// goal completion) are local-tracker state, not server rows — so unlike
// every other action here there's nothing else to insert, just the XP grant.
export async function awardStudyXp(reason: 'study_pomodoro' | 'study_deep_focus' | 'study_goal'): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const xpAwarded = await awardXp(XP[reason], reason);
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Could not award XP.' };
  }
}

// Study goals have no server row of their own (StudyGoal lives in local
// AsyncStorage) — this is purely so the verification answer has somewhere
// durable to live for the weekly report, via save_goal_reflection (migration
// 0031). It does not gate XP or completion; that stays local/client-side,
// same as it's always been for Study goals.
export async function saveGoalReflection(goalText: string, reflection: ReflectionPayload): Promise<ActionResult> {
  const { error } = await supabase.rpc('save_goal_reflection', {
    p_goal_text: goalText,
    p_answers: reflection,
    p_source: reflection.source,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

// Fire-and-forget: completes any of today's pending journal/mood/breathe/win
// challenges of this kind (migration 0018). Never blocks or fails the real
// action it's attached to — a missed auto-complete just means the challenge
// stays pending, not that the mood/journal/etc. write is lost.
function autoCompleteChallenges(kind: 'journal' | 'mood' | 'breathe' | 'win'): void {
  supabase.rpc('auto_complete_challenges', { p_kind: kind }).then(() => {});
}

// Fire-and-forget: server-verified (migration 0020) — checks real
// journal_entries/wins rows for the last 7 UTC days, not any client-side
// streak state. No-ops (returns 0) if not eligible or already claimed this
// window. Petals land silently; the balance shown on Pet/Profile just goes
// up, same as any other Petals grant.
function tryClaimReflectionStreak(): void {
  supabase.rpc('claim_reflection_streak').then(() => {});
}

function uid(): Promise<string | null> {
  return supabase.auth.getUser().then(({ data }) => data?.user?.id ?? null);
}

// ----------------------------------------------------------------------------
// 60-second check-in
// ----------------------------------------------------------------------------
export async function saveCheckin(
  mood: number,
  goal: string,
  reflection: string,
): Promise<ActionResult<{ xpAwarded: boolean }>> {
  // M10: the DB's own CHECK constraint already rejects an out-of-range mood
  // (checkins.mood between 1 and 10) — this just gives a clean message
  // before ever hitting the network, instead of a raw constraint error.
  if (!Number.isInteger(mood) || mood < 1 || mood > 10) {
    return { ok: false, error: 'Mood must be between 1 and 10.' };
  }
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('checkins').insert({
      user_id: id, mood, goal, reflection,
    });
    if (error) return { ok: false, error: error.message };
    const xpAwarded = await awardXp(XP.checkin, 'checkin');
    await bumpStreak();
    track('checkin_completed');
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

// The post-checkin celebration (app/checkin.tsx) needs the just-bumped
// streak number to display, but saveCheckin() itself returns nothing —
// bump_streak is a separate RPC with no return value. One extra read
// straight off profiles rather than threading a return value through
// bumpStreak/saveCheckin's shared ActionResult<void> shape.
export async function getCurrentStreak(): Promise<number> {
  const id = await uid();
  if (!id) return 0;
  const { data } = await supabase.from('profiles').select('streak').eq('id', id).single();
  return data?.streak ?? 0;
}

// ----------------------------------------------------------------------------
// Mood log (standalone quick mood, distinct from the full check-in)
// ----------------------------------------------------------------------------
// Beta-testing finding (Aug 2026): a bug-hunt pass reported this as an
// unlimited XP-farming exploit — rapid repeat taps each showed a "+5 XP"
// toast. Verified directly against the live RPC (two award_xp_for_reason
// calls a few seconds apart): the SERVER correctly no-ops the second one
// (award_xp_for_reason's 2-hour mood cooldown, migration 0066, is working —
// both calls returned the identical unchanged XP total). The real bug was
// narrower: the client showed the toast unconditionally on any successful
// RPC response, never checking whether XP actually moved. xpAwarded below
// is that check, so the caller can show an honest toast.
export async function logMood(score: number): Promise<ActionResult<{ xpAwarded: boolean }>> {
  if (!Number.isInteger(score) || score < 1 || score > 10) {
    return { ok: false, error: 'Mood must be between 1 and 10.' };
  }
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    // A mood-only log is stored as a check-in with no goal/reflection.
    const { error } = await supabase.from('checkins').insert({
      user_id: id, mood: score, goal: null, reflection: null,
    });
    if (error) return { ok: false, error: error.message };
    const xpAwarded = await awardXp(XP.mood, 'mood');
    autoCompleteChallenges('mood');
    // Score itself is never sent — see lib/analytics.ts's header.
    track('mood_logged', { focusArea: 'mind' });
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

// ----------------------------------------------------------------------------
// Breathing session complete
// ----------------------------------------------------------------------------
export async function completeBreathing(): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const xpAwarded = await awardXp(XP.breathing, 'breathing');
    autoCompleteChallenges('breathe');
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Could not award XP.' };
  }
}

// ----------------------------------------------------------------------------
// 5-4-3-2-1 grounding — the 5 typed answers are real content, saved as a real
// journal entry (same table, same reflection-streak/challenge side effects
// journaling already has) rather than discarded on Finish.
// ----------------------------------------------------------------------------
export async function completeGrounding(answers: string[]): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const labels = ['5 things I could see', '4 things I could touch', '3 things I could hear', '2 things I could smell', '1 thing I could taste'];
    const body = '5-4-3-2-1 grounding exercise:\n' + labels.map((l, i) => `${l}: ${answers[i]}`).join('\n');
    const { error } = await supabase.from('journal_entries').insert({ user_id: id, body, crisis_flag: false });
    if (error) return { ok: false, error: error.message };
    const xpAwarded = await awardXp(XP.grounding, 'grounding');
    autoCompleteChallenges('journal');
    tryClaimReflectionStreak();
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

// ----------------------------------------------------------------------------
// Wins jar
// ----------------------------------------------------------------------------
export async function addWin(text: string): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('wins').insert({ user_id: id, text });
    if (error) return { ok: false, error: error.message };
    const xpAwarded = await awardXp(XP.win, 'win');
    autoCompleteChallenges('win');
    tryClaimReflectionStreak();
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

export async function listWins(): Promise<ActionResult<{ id: string; text: string; created_at: string }[]>> {
  const { data, error } = await supabase
    .from('wins')
    .select('id, text, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data ?? [] };
}

// ----------------------------------------------------------------------------
// Journal (crisis flag is set by the caller after local keyword scan)
// ----------------------------------------------------------------------------
// Data Auto-Burn: `burn` marks an entry to self-delete 24h after writing —
// a safe space to vent without a permanent record. burn_at is nullable
// server-side (migration 0056); omitting it (burn=false) keeps today's
// permanent-by-default behavior for every existing caller.
export async function saveJournal(body: string, crisisFlag: boolean, burn = false): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('journal_entries').insert({
      user_id: id, body, crisis_flag: crisisFlag,
      burn_at: burn ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : null,
    });
    if (error) return { ok: false, error: error.message };
    const xpAwarded = await awardXp(XP.journal, 'journal');
    autoCompleteChallenges('journal');
    tryClaimReflectionStreak();
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

export async function listJournal(): Promise<ActionResult<{ id: string; body: string; created_at: string; burnAt: string | null }[]>> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('id, body, created_at, burn_at')
    // A burned entry must never render again once its time is up, even the
    // instant it expires — this check happens on every read rather than
    // relying only on migration 0056's prune-on-next-write trigger, which
    // could otherwise leave an expired-but-not-yet-deleted row visible.
    .or(`burn_at.is.null,burn_at.gt.${new Date().toISOString()}`)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).map((e: any) => ({ id: e.id, body: e.body, created_at: e.created_at, burnAt: e.burn_at })) };
}

// ----------------------------------------------------------------------------
// Values / Why (single row upsert)
// ----------------------------------------------------------------------------
export async function saveValues(body: string): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { data: existing } = await supabase
      .from('values_statements').select('user_id').eq('user_id', id).maybeSingle();
    const { error } = await supabase
      .from('values_statements')
      .upsert({ user_id: id, body, updated_at: new Date().toISOString() });
    if (error) return { ok: false, error: error.message };
    const xpAwarded = !existing;
    if (xpAwarded) await awardXp(XP.values, 'values'); // award once, on first save
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

export async function getValues(): Promise<string> {
  const { data } = await supabase.from('values_statements').select('body').maybeSingle();
  return data?.body ?? '';
}

// ----------------------------------------------------------------------------
// Streak maintenance. Called after a check-in. Reads today's check-in count and
// updates the streak via a dedicated RPC (defined in migration 0005 below).
// ----------------------------------------------------------------------------
async function bumpStreak(): Promise<void> {
  // Same tzOffsetMin convention as /api/weekly-reflection: the server
  // computes "today" against the client's own calendar day, not its own
  // (UTC), so a check-in right after local midnight isn't silently treated
  // as the same day as yesterday's, and the reverse doesn't inflate the gap.
  const { error } = await supabase.rpc('bump_streak', { p_tz_offset_min: new Date().getTimezoneOffset() });
  if (error) throw new Error(error.message);
}

// Distinct from the streak freeze: freeze prevents a break before it happens
// (if a token is owned); repair recovers a streak that has already broken,
// free, once, within 48 hours (migration 0046). useProfile's
// preBreakStreak/streakBrokenAt tell the UI whether this offer is live.
export async function repairStreak(): Promise<ActionResult<number>> {
  const { data, error } = await supabase.rpc('repair_streak');
  if (error) return { ok: false, error: error.message.replace(/^.*?:\s*/, '') };
  return { ok: true, data: data as number };
}

// ----------------------------------------------------------------------------
// Community: posts + threaded replies. Writes are blocked server-side for
// banned users (RLS), so a rejected insert surfaces as a friendly error.
// ----------------------------------------------------------------------------
export interface PostRow {
  id: string; author_id: string; body: string; created_at: string;
  author?: { display_name: string };
  replies?: ReplyRow[];
  likeCount: number;
  likedByMe: boolean;
}
export interface ReplyRow {
  id: string; post_id: string; author_id: string; body: string; created_at: string;
  author?: { display_name: string };
}

export async function listFeed(): Promise<ActionResult<PostRow[]>> {
  const { data: posts, error } = await supabase
    .from('posts')
    .select('id, author_id, body, created_at, author:profiles(display_name)')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return { ok: false, error: error.message };

  const ids = (posts ?? []).map((p: any) => p.id);
  let repliesByPost: Record<string, ReplyRow[]> = {};
  const likeCounts: Record<string, number> = {};
  const likedByMe: Record<string, boolean> = {};
  if (ids.length) {
    const [{ data: replies }, counts, myLikes] = await Promise.all([
      supabase
        .from('replies')
        .select('id, post_id, author_id, body, created_at, author:profiles(display_name)')
        .in('post_id', ids)
        .order('created_at', { ascending: true })
        .limit(500),
      supabase.rpc('post_like_counts', { p_post_ids: ids }),
      supabase.from('post_likes').select('post_id').in('post_id', ids),
    ]);
    for (const r of replies ?? []) {
      (repliesByPost[r.post_id] ||= []).push(r as unknown as ReplyRow);
    }
    for (const row of (counts.data ?? []) as { post_id: string; count: number }[]) {
      likeCounts[row.post_id] = Number(row.count);
    }
    for (const row of (myLikes.data ?? []) as { post_id: string }[]) {
      likedByMe[row.post_id] = true;
    }
  }
  const withReplies = (posts ?? []).map((p: any) => ({
    ...p,
    replies: repliesByPost[p.id] ?? [],
    likeCount: likeCounts[p.id] ?? 0,
    likedByMe: !!likedByMe[p.id],
  }));
  return { ok: true, data: withReplies as PostRow[] };
}

// Real like/unlike — replaces the old locally-stored, hash-fabricated count.
export async function toggleLike(postId: string, currentlyLiked: boolean): Promise<ActionResult> {
  const id = await uid();
  if (!id) return { ok: false, error: 'Not signed in.' };
  if (currentlyLiked) {
    const { error } = await supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabase.from('post_likes').insert({ post_id: postId, user_id: id });
    if (error) return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function createPost(body: string): Promise<ActionResult<{ xpAwarded: boolean }>> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('posts').insert({ author_id: id, body });
    if (error) {
      // RLS rejection for banned users shows as a policy error.
      if (error.message.toLowerCase().includes('row-level') || error.code === '42501') {
        return { ok: false, error: 'Posting is disabled on your account.' };
      }
      return { ok: false, error: error.message };
    }
    const xpAwarded = await awardXp(XP.community_post, 'community_post');
    track('community_post_created');
    return { ok: true, data: { xpAwarded } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

export async function createReply(postId: string, body: string): Promise<ActionResult> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('replies').insert({ post_id: postId, author_id: id, body });
    if (error) {
      if (error.message.toLowerCase().includes('row-level') || error.code === '42501') {
        return { ok: false, error: 'Replying is disabled on your account.' };
      }
      // posts -> replies.post_id is ON DELETE CASCADE (migration 0006) — if
      // the author deleted the post between this reply screen opening and
      // submission, the insert fails with a foreign-key violation. Without
      // this branch that showed the raw Postgres message verbatim.
      if (error.code === '23503') {
        return { ok: false, error: 'This post was removed.' };
      }
      return { ok: false, error: error.message };
    }
    return { ok: true, data: undefined };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

// Own-content only — enforced both by the posts_delete/replies_delete RLS
// policies (migration 0006) and this explicit author_id check.
export async function deletePost(postId: string): Promise<ActionResult> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('posts').delete().eq('id', postId).eq('author_id', id);
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: undefined };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

export async function deleteReply(replyId: string): Promise<ActionResult> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('replies').delete().eq('id', replyId).eq('author_id', id);
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: undefined };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

// Writes a real, human-reviewable report row (migration 0029) — server
// checks the target actually exists and dedupes per reporter/target, so
// this can't be spammed against the same post/reply.
export async function reportContent(
  targetType: 'post' | 'reply',
  targetId: string,
  reason?: string,
): Promise<ActionResult> {
  const { error } = await supabase.rpc('report_content', {
    p_target_type: targetType, p_target_id: targetId, p_reason: reason ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

// ----------------------------------------------------------------------------
// Community display alias — a real, user-chosen anonymous name (migration
// 0011). community_alias_for() is a narrow SECURITY DEFINER function that
// exposes ONLY the alias column for a set of ids; nothing else about another
// user's profile becomes readable.
// ----------------------------------------------------------------------------
export async function setCommunityAlias(alias: string): Promise<ActionResult> {
  try {
    const id = await uid();
    if (!id) return { ok: false, error: 'Not signed in.' };
    const { error } = await supabase.from('profiles').update({ community_alias: alias }).eq('id', id);
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: undefined };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Something went wrong.' };
  }
}

export async function getCommunityAliases(ids: string[]): Promise<Record<string, string | null>> {
  if (ids.length === 0) return {};
  try {
    const { data } = await supabase.rpc('community_alias_for', { p_ids: [...new Set(ids)] });
    const map: Record<string, string | null> = {};
    for (const row of data ?? []) map[row.id] = row.community_alias;
    return map;
  } catch {
    return {}; // pseudonymFor() fallback in the UI still works with an empty alias map
  }
}

// ----------------------------------------------------------------------------
// Challenges — server-backed (migrations 0015-0017). Creating and completing
// both go through SECURITY DEFINER functions (genuine-text validation,
// generation cap, reflection-required anti-farming XP), never a direct table
// write — see those migrations for why a raw insert/update wouldn't hold.
// ----------------------------------------------------------------------------
export interface ChallengeRow {
  id: string;
  text: string;
  source: 'manual' | 'ai';
  kind: 'manual' | 'journal' | 'mood' | 'breathe' | 'win';
  created_at: string;
  completed_at: string | null;
  reflection: Record<string, string> | null;
  xp_awarded: number;
}

// Seeds one random journal/mood/breathe/win challenge for today if none
// exists yet (migration 0018) — call before listing so there's always
// something auto-completable. No-op past the first call each day.
export async function ensureDailyObservableChallenge(): Promise<void> {
  await supabase.rpc('ensure_daily_observable_challenge');
}

export async function listTodayChallenges(): Promise<ActionResult<ChallengeRow[]>> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from('challenges')
    .select('id, text, source, kind, created_at, completed_at, reflection, xp_awarded')
    .gte('created_at', start.toISOString())
    .order('created_at', { ascending: true });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data ?? [] };
}

// For lib/adaptiveDifficulty.ts's completion-rate signal — a rolling
// window, not just today, so a single bad/good day can't swing it.
export async function listRecentChallenges(days: number): Promise<ActionResult<{ completed_at: string | null }[]>> {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const { data, error } = await supabase
    .from('challenges')
    .select('completed_at')
    .gte('created_at', since);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data ?? [] };
}

// For lib/adaptiveDifficulty.ts's mood-average signal. Reads real mood
// values from checkins — both full check-ins and quick mood-only logs write
// here, so this reflects everything the user has actually logged.
export async function listRecentMoods(days: number): Promise<ActionResult<number[]>> {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const { data, error } = await supabase
    .from('checkins')
    .select('mood')
    .gte('created_at', since)
    .order('created_at', { ascending: false });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: (data ?? []).map((r) => r.mood as number) };
}

// For lib/patternInsights.ts — same window as listRecentMoods but keeps the
// timestamp on each entry, needed to match mood entries to journal days.
export async function listRecentMoodEntries(days: number): Promise<ActionResult<{ mood: number; created_at: string }[]>> {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const { data, error } = await supabase
    .from('checkins')
    .select('mood, created_at')
    .gte('created_at', since)
    .order('created_at', { ascending: false });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data ?? [] };
}

export async function addManualChallenge(text: string): Promise<ActionResult> {
  const { error } = await supabase.rpc('add_manual_challenge', { p_text: text });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function generateChallenges(items: string[]): Promise<ActionResult> {
  const { error } = await supabase.rpc('generate_challenges', { p_items: items });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function challengeGenerationsRemaining(): Promise<number> {
  const { data, error } = await supabase.rpc('challenge_generations_remaining_today');
  if (error) return 0;
  return data ?? 0;
}

// reflection is whatever JSON-serializable shape the caller collected — the
// server only requires it be present and non-empty (see complete_challenge,
// migration 0017), never validating its shape. Today that's a
// ReflectionPayload (lib/useTaskVerification.tsx's task-specific
// question/answer questionnaire).
export async function completeChallenge(
  id: string,
  reflection: ReflectionPayload,
): Promise<ActionResult<number>> {
  const { data, error } = await supabase.rpc('complete_challenge', { p_challenge_id: id, p_reflection: reflection });
  if (error) return { ok: false, error: error.message };
  track('challenge_completed');
  return { ok: true, data: data ?? 0 };
}

export async function deletePendingChallenge(id: string): Promise<ActionResult> {
  const { error } = await supabase.from('challenges').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

// Personal Records — the "your own best," non-fixed counterpart to the fixed
// Awards badges above (migration 0047, expanded 0062). Computed fresh from
// real ledger/content history on every call rather than a stored
// high-water mark, so it can't drift out of sync with the real data.
export interface PersonalRecords {
  longestStreakEver: number;
  bestMonthCheckins: number;
  bestWeekPetals: number;
  bestDayXp: number;
  longestPostingStreak: number;
}
export async function getPersonalRecords(): Promise<PersonalRecords> {
  const { data, error } = await supabase.rpc('personal_records').maybeSingle();
  const row = data as {
    longest_streak_ever: number; best_month_checkins: number;
    best_week_petals: number; best_day_xp: number; longest_posting_streak: number;
  } | null;
  if (error || !row) {
    return { longestStreakEver: 0, bestMonthCheckins: 0, bestWeekPetals: 0, bestDayXp: 0, longestPostingStreak: 0 };
  }
  return {
    longestStreakEver: row.longest_streak_ever ?? 0,
    bestMonthCheckins: row.best_month_checkins ?? 0,
    bestWeekPetals: row.best_week_petals ?? 0,
    bestDayXp: row.best_day_xp ?? 0,
    longestPostingStreak: row.longest_posting_streak ?? 0,
  };
}

// ----------------------------------------------------------------------------
// Aggregate stats for the badges screen. Uses head:true count queries so we
// fetch counts, not rows. XP/streak come from the profile.
// ----------------------------------------------------------------------------
// Which species belong to which world — mirrors lib/petSystem/registry.ts's
// SPECIES_ORDER grouping. Duplicated here (not imported) deliberately: this
// is purely for a client-side progress DISPLAY (X/8 owned), not a security
// boundary — the actual badge grant is verified server-side against the
// real pet_species table (record_badge_earned(), migration 0080), so a
// stale copy here can only ever under/over-count a progress number, never
// forge an unearned badge. Update when a new world/species ships.
const MEADOW_SPECIES = ['cat', 'dog', 'rabbit', 'frog', 'owl', 'penguin', 'fox', 'panda'];
const CORAL_COVE_SPECIES = ['coral_axolotl', 'coral_seahorse', 'coral_crab'];
const MISTWOOD_SPECIES = ['mistwood_hedgehog', 'mistwood_moth', 'mistwood_raccoon'];

export async function loadBadgeStats(): Promise<{
  xp: number; streak: number; checkins: number; wins: number;
  journalEntries: number; posts: number; breathingSessions: number;
  valuesSet: boolean; lettersSealed: number; accessoriesOwned: number;
  monthCheckins: number; monthJournalEntries: number; monthWins: number; monthBreathingSessions: number;
  legendaryPetsHatched: number; neonPets: number; tradesCompleted: number; shinyPetsHatched: number;
  meadowSpeciesOwned: number; coralCoveSpeciesOwned: number; mistwoodSpeciesOwned: number;
}> {
  const id = await uid();
  const zero = {
    xp: 0, streak: 0, checkins: 0, wins: 0, journalEntries: 0, posts: 0,
    breathingSessions: 0, valuesSet: false, lettersSealed: 0, accessoriesOwned: 0,
    monthCheckins: 0, monthJournalEntries: 0, monthWins: 0, monthBreathingSessions: 0,
    legendaryPetsHatched: 0, neonPets: 0, tradesCompleted: 0, shinyPetsHatched: 0,
    meadowSpeciesOwned: 0, coralCoveSpeciesOwned: 0, mistwoodSpeciesOwned: 0,
  };
  if (!id) return zero;

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const monthStartIso = monthStart.toISOString();

  const [
    prof, checkins, wins, journal, posts, letters, values, inventory, ledger,
    monthCheckins, monthJournal, monthWins, monthLedger,
    legendaryPets, neonPets, trades, shinyPets, speciesRows,
  ] = await Promise.all([
    supabase.from('profiles').select('xp, streak').eq('id', id).single(),
    supabase.from('checkins').select('id', { count: 'exact', head: true }),
    supabase.from('wins').select('id', { count: 'exact', head: true }),
    supabase.from('journal_entries').select('id', { count: 'exact', head: true }),
    supabase.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', id),
    // future_letters has no SELECT policy (migration 0012) — a direct count
    // here silently returns 0 under RLS, not an error. letters_sealed_count()
    // (migration 0023) is the real read path, count-only like my_letters().
    supabase.rpc('letters_sealed_count'),
    supabase.from('values_statements').select('user_id').maybeSingle(),
    supabase.from('inventory').select('item_key, qty'),
    supabase.from('xp_ledger').select('id', { count: 'exact', head: true }).eq('reason', 'breathing'),
    // Seasonal (this-month) counterparts of the same real tables above —
    // the rotating monthly badges (lib/badges.ts's SEASONAL_TEMPLATES) key
    // off these, not off any separate/fabricated tracking.
    supabase.from('checkins').select('id', { count: 'exact', head: true }).gte('created_at', monthStartIso),
    supabase.from('journal_entries').select('id', { count: 'exact', head: true }).gte('created_at', monthStartIso),
    supabase.from('wins').select('id', { count: 'exact', head: true }).gte('created_at', monthStartIso),
    supabase.from('xp_ledger').select('id', { count: 'exact', head: true }).eq('reason', 'breathing').gte('created_at', monthStartIso),
    // Gamification-coherence review, Aug 2026: badges previously knew
    // nothing about the Pets system at all. user_pets/trade_offers RLS
    // already scopes every one of these to the caller's own rows, same as
    // every other count query above.
    supabase.from('user_pets').select('id', { count: 'exact', head: true }).eq('rarity', 'legendary'),
    supabase.from('user_pets').select('id', { count: 'exact', head: true }).gte('neon_level', 1),
    supabase.from('trade_offers').select('id', { count: 'exact', head: true }).eq('status', 'accepted'),
    // Shiny variant (migration 0064) — same "count-only, RLS already scopes
    // to the caller" posture as the three pet queries above it.
    supabase.from('user_pets').select('id', { count: 'exact', head: true }).eq('is_shiny', true),
    // pets-worlds Phase 4 (migration 0080) — world-completion badges need
    // the actual set of distinct owned species, not just a count, so this
    // one isn't a head:true count query like the others.
    supabase.from('user_pets').select('species_key'),
  ]);

  const accessoriesOwned = (inventory.data ?? []).filter((r: any) => r.item_key.startsWith('pet_') && r.qty > 0).length;

  const ownedSpecies = new Set((speciesRows.data ?? []).map((r: any) => r.species_key as string));
  const countOwned = (roster: string[]) => roster.filter((s) => ownedSpecies.has(s)).length;

  return {
    xp: prof.data?.xp ?? 0,
    streak: prof.data?.streak ?? 0,
    checkins: checkins.count ?? 0,
    wins: wins.count ?? 0,
    journalEntries: journal.count ?? 0,
    posts: posts.count ?? 0,
    breathingSessions: ledger.count ?? 0,
    valuesSet: !!values.data,
    lettersSealed: letters.data ?? 0,
    accessoriesOwned,
    monthCheckins: monthCheckins.count ?? 0,
    monthJournalEntries: monthJournal.count ?? 0,
    monthWins: monthWins.count ?? 0,
    monthBreathingSessions: monthLedger.count ?? 0,
    legendaryPetsHatched: legendaryPets.count ?? 0,
    neonPets: neonPets.count ?? 0,
    tradesCompleted: trades.count ?? 0,
    shinyPetsHatched: shinyPets.count ?? 0,
    meadowSpeciesOwned: countOwned(MEADOW_SPECIES),
    coralCoveSpeciesOwned: countOwned(CORAL_COVE_SPECIES),
    mistwoodSpeciesOwned: countOwned(MISTWOOD_SPECIES),
  };
}

// Ambient Social Proof (beta-testing UX pass, Aug 2026) — Home's quiet
// "N moments of focus shared today" line. Aggregate-only (migration 0081),
// same anonymity posture as post_like_counts(): a single cross-user count,
// never a breakdown. Returns null (hide the stat entirely) both on a real
// error and if neither the Edge Function nor the RPC is available yet
// (migration/deploy not applied) — same graceful-degradation shape as
// every AI feature's non-AI fallback, nothing to alarm the user with
// either way.
//
// Task #322: primary logic now lives in the community-pulse-today Edge
// Function (supabase/functions/) — a stable, no-lock read, so safe to
// move off Postgres unlike anything in this schema depending on a
// single-transaction advisory/row lock. Falls back to the original RPC
// (still present, unused once deployed) if the function 404s or errors.
export async function getCommunityPulseToday(): Promise<number | null> {
  const fn = await supabase.functions.invoke('community-pulse-today');
  if (!fn.error && fn.data && typeof fn.data.pulse === 'number') return fn.data.pulse;

  const { data, error } = await supabase.rpc('community_pulse_today');
  if (error || typeof data !== 'number') return null;
  return data;
}
