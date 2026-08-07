// ============================================================================
// lib/friends.ts — client wrappers for real Équilibre-to-Équilibre friend
// connections (migration 0067). Mirrors lib/petSystem/petStore.ts's style:
// every mutation returns a typed {ok,error} ActionResult.
// ----------------------------------------------------------------------------
// Deliberately not the same thing as app/support.tsx's "Trusted Contacts" —
// those are a local-only phone book (name + number for tel:/sms: links)
// with no server-side account on the other end. This is a real two-account
// link, used for exactly one thing: a non-competitive weekly check-in count
// comparison, never journal/mood content (see the migration's own header).
// ============================================================================

import { supabase } from './supabase';
import { ActionResult } from './actions';

export interface Friend {
  friendId: string;
  displayName: string;
  connectedAt: string;
}

export interface WeeklyCheckinCounts {
  myCount: number;
  friendCount: number;
}

export async function generateInviteCode(): Promise<ActionResult<string>> {
  const { data, error } = await supabase.rpc('generate_friend_invite_code');
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data as string };
}

export async function redeemInviteCode(code: string): Promise<ActionResult<string>> {
  const { data, error } = await supabase.rpc('redeem_friend_invite_code', { p_code: code.trim() });
  if (error) return { ok: false, error: error.message.replace(/^.*?:\s*/, '') };
  return { ok: true, data: data as string };
}

export async function listFriends(): Promise<ActionResult<Friend[]>> {
  const { data, error } = await supabase.rpc('list_friends');
  if (error) return { ok: false, error: error.message };
  const rows = (data ?? []) as { friend_id: string; display_name: string; connected_at: string }[];
  return { ok: true, data: rows.map((r) => ({ friendId: r.friend_id, displayName: r.display_name, connectedAt: r.connected_at })) };
}

export async function removeFriend(friendId: string): Promise<ActionResult> {
  const { error } = await supabase.rpc('remove_friend', { p_friend_id: friendId });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function weeklyCheckinCounts(friendId: string): Promise<ActionResult<WeeklyCheckinCounts>> {
  const { data, error } = await supabase.rpc('weekly_checkin_counts', { p_friend_id: friendId }).maybeSingle();
  if (error) return { ok: false, error: error.message };
  const row = data as { my_count: number; friend_count: number } | null;
  return { ok: true, data: { myCount: row?.my_count ?? 0, friendCount: row?.friend_count ?? 0 } };
}
