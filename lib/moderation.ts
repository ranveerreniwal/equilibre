// ============================================================================
// lib/moderation.ts — community content screening.
// ----------------------------------------------------------------------------
// Text pattern matching (moderateText) runs entirely on the client before a
// post/reply is submitted — no text ever leaves the device for this check.
// Four categories, checked in order of severity. A self-harm match never
// just blocks — it also routes the user to Support, matching ORIGINAL.html's
// specific "redirect, don't just block" behavior for that category.
//
// Escalating timeouts (warn -> 1min -> 5min -> 30min -> 24hr) are tracked
// server-side (migration 0059's user_moderation_strikes + RPCs) — separate
// from the server-side, admin-set permanent community_banned flag
// (lib/actions.ts). M-07 (security audit): this used to live in per-device
// AsyncStorage, so clearing local data, reinstalling, or logging in on
// another device fully reset an active timeout; a real strike record now
// survives all three.
// ============================================================================

import { supabase } from './supabase';
import { PROFANITY_PATTERNS, HARASSMENT_PATTERNS, SEXUAL_PATTERNS } from '../backend/lib/contentPatterns';

export type ModCategory = 'selfharm' | 'harassment' | 'sexual' | 'profanity';

const PATTERNS: Record<ModCategory, RegExp[]> = {
  // Deliberately NOT shared with aiSafety.ts's self-harm patterns — see
  // backend/lib/contentPatterns.ts's header for why. This list exists to
  // catch a user expressing self-harm ideation, however gently, so the app
  // can redirect them to Support — broader on purpose, not a "block" list.
  selfharm: [
    /\bkill(ing)?\s+myself\b/i, /\bend(ing)?\s+(it|my life)\b/i, /\bsuicid/i,
    /\bwant\s+to\s+die\b/i, /\bself[-\s]?harm/i, /\bhurt(ing)?\s+myself\b/i,
    /\bno\s+reason\s+to\s+(live|go on)\b/i, /\bcan'?t\s+go\s+on\b/i,
  ],
  harassment: [...HARASSMENT_PATTERNS, /\bi\s+hate\s+you\b/i, /\bnobody\s+likes\s+you\b/i],
  sexual: SEXUAL_PATTERNS,
  profanity: PROFANITY_PATTERNS,
};

const SEVERITY: ModCategory[] = ['selfharm', 'harassment', 'sexual', 'profanity'];

export function moderateText(text: string): { blocked: boolean; category: ModCategory | null } {
  for (const cat of SEVERITY) {
    if (PATTERNS[cat].some((re) => re.test(text))) return { blocked: true, category: cat };
  }
  return { blocked: false, category: null };
}

// ---- escalating server-tracked timeout ------------------------------------
interface ModState { strikes: number; blockedUntil: number | null }
const EMPTY_STATE: ModState = { strikes: 0, blockedUntil: null };

function rowToState(row: { strikes: number; blocked_until: string | null } | null | undefined): ModState {
  if (!row) return EMPTY_STATE;
  return { strikes: row.strikes, blockedUntil: row.blocked_until ? new Date(row.blocked_until).getTime() : null };
}

export async function getModState(): Promise<ModState> {
  const { data, error } = await supabase
    .rpc('get_moderation_state')
    .maybeSingle<{ strikes: number; blocked_until: string | null }>();
  if (error || !data) return EMPTY_STATE;
  return rowToState(data);
}

export function modBlockedRemainingMs(state: ModState): number {
  if (!state.blockedUntil) return 0;
  return Math.max(0, state.blockedUntil - Date.now());
}

export function modFormatDuration(ms: number): string {
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.ceil(mins / 60);
  return `${hrs} hr`;
}

// Records a strike server-side and returns the new state (with blockedUntil
// set per the escalation ladder computed in record_moderation_strike()). A
// self-harm strike doesn't escalate the timeout the same way — it's about
// getting the person to Support, not punishing them — same special case the
// RPC itself applies.
export async function recordStrike(category: ModCategory): Promise<ModState> {
  const { data, error } = await supabase
    .rpc('record_moderation_strike', { p_category: category })
    .maybeSingle<{ strikes: number; blocked_until: string | null }>();
  if (error || !data) return EMPTY_STATE;
  return rowToState(data);
}
