// ============================================================================
// lib/guilds.ts — cooperative Guilds (task #321).
// ----------------------------------------------------------------------------
// Thin wrapper over the RPCs in supabase/migrations/0085_guilds.sql. Pooled
// XP/Petals are always server-computed, live values — nothing here ever
// sums a ledger client-side or trusts a locally-cached total, same
// discipline as getSuggestedTradePrice (lib/petSystem/petStore.ts).
// ============================================================================

import { supabase } from './supabase';
import { ActionResult } from './actions';

export interface Guild {
  id: string;
  name: string;
  emoji: string;
  memberCount: number;
  pooledXp: number;
  pooledPetals: number;
  isMine: boolean;
  createdAt: string;
}

export interface GuildRosterEntry {
  userId: string;
  displayName: string;
  joinedAt: string;
  contributedXp: number;
  contributedPetals: number;
}

function mapGuildRow(r: any): Guild {
  return {
    id: r.id,
    name: r.name,
    emoji: r.emoji,
    memberCount: r.member_count,
    pooledXp: Number(r.pooled_xp) || 0,
    pooledPetals: Number(r.pooled_petals) || 0,
    isMine: !!r.is_mine,
    createdAt: r.created_at,
  };
}

// null (not an empty array) means the RPC isn't available yet (migration
// 0085 not applied) — callers should treat that as "Guilds not ready yet,"
// not "no guilds exist."
export async function listGuilds(): Promise<Guild[] | null> {
  const { data, error } = await supabase.rpc('list_guilds');
  if (error || !Array.isArray(data)) return null;
  return data.map(mapGuildRow);
}

export async function myGuild(): Promise<Guild | null> {
  const guilds = await listGuilds();
  return guilds?.find((g) => g.isMine) ?? null;
}

export async function createGuild(name: string, emoji: string = '🌱'): Promise<ActionResult<string>> {
  const { data, error } = await supabase.rpc('create_guild', { p_name: name, p_emoji: emoji });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: data as string };
}

export async function joinGuild(guildId: string): Promise<ActionResult> {
  const { error } = await supabase.rpc('join_guild', { p_guild_id: guildId });
  if (error) {
    if (error.message.includes('full')) return { ok: false, error: 'That guild is full.' };
    return { ok: false, error: error.message };
  }
  return { ok: true, data: undefined };
}

export async function leaveGuild(): Promise<ActionResult> {
  const { error } = await supabase.rpc('leave_guild');
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

export async function guildRoster(guildId: string): Promise<GuildRosterEntry[] | null> {
  const { data, error } = await supabase.rpc('guild_roster', { p_guild_id: guildId });
  if (error || !Array.isArray(data)) return null;
  return data.map((r: any) => ({
    userId: r.user_id,
    displayName: r.display_name,
    joinedAt: r.joined_at,
    contributedXp: Number(r.contributed_xp) || 0,
    contributedPetals: Number(r.contributed_petals) || 0,
  }));
}

// Opportunistic, best-effort — same posture as syncHealthActivity
// (lib/healthSync.ts) and registerPushToken (lib/notifications.ts). Safe to
// call redundantly; a failed call just means milestones get checked next
// time. Server re-verifies everything, so nothing here is trusted input.
export async function checkGuildMilestones(): Promise<void> {
  try {
    await supabase.rpc('check_guild_milestones');
  } catch {
    // best-effort
  }
}
