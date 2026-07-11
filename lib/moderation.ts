// ============================================================================
// lib/moderation.ts — on-device community content screening.
// ----------------------------------------------------------------------------
// Runs entirely on the client before a post/reply is submitted (no text ever
// leaves the device for this check). Four categories, checked in order of
// severity. A self-harm match never just blocks — it also routes the user to
// Support, matching ORIGINAL.html's specific "redirect, don't just block"
// behavior for that category.
//
// Escalating timeouts (warn -> 1min -> 5min -> 30min -> 24hr) are tracked
// per-device in AsyncStorage, separate from the server-side, admin-set
// permanent community_banned flag (lib/actions.ts) — this is a fast local
// speed bump, not the account-level enforcement.
// ============================================================================

import { getJSON, setJSON } from './localStore';

export type ModCategory = 'selfharm' | 'harassment' | 'sexual' | 'profanity';

const PATTERNS: Record<ModCategory, RegExp[]> = {
  selfharm: [
    /\bkill(ing)?\s+myself\b/i, /\bend(ing)?\s+(it|my life)\b/i, /\bsuicid/i,
    /\bwant\s+to\s+die\b/i, /\bself[-\s]?harm/i, /\bhurt(ing)?\s+myself\b/i,
    /\bno\s+reason\s+to\s+(live|go on)\b/i, /\bcan'?t\s+go\s+on\b/i,
  ],
  harassment: [
    /\bkill\s+yourself\b/i, /\bkys\b/i, /\bi\s+hate\s+you\b/i,
    /\byou'?re\s+(so\s+)?(stupid|worthless|pathetic|ugly)\b/i, /\bnobody\s+likes\s+you\b/i,
  ],
  sexual: [/\bnudes?\b/i, /\bsend\s+pics?\b/i, /\bnaked\b/i, /\bporn/i],
  profanity: [/\bf+u+c+k+/i, /\bs+h+i+t+/i, /\bb+i+t+c+h+/i, /\ba+s+s+h+o+l+e+/i],
};

const SEVERITY: ModCategory[] = ['selfharm', 'harassment', 'sexual', 'profanity'];

export function moderateText(text: string): { blocked: boolean; category: ModCategory | null } {
  for (const cat of SEVERITY) {
    if (PATTERNS[cat].some((re) => re.test(text))) return { blocked: true, category: cat };
  }
  return { blocked: false, category: null };
}

// ---- escalating local timeout ---------------------------------------------
const STORAGE_KEY = 'eq_mod_strikes_v1';
const ESCALATION_MS = [0, 0, 60_000, 5 * 60_000, 30 * 60_000, 24 * 3600_000]; // index = strike count

interface ModState { strikes: number; blockedUntil: number | null }

export async function getModState(): Promise<ModState> {
  return getJSON<ModState>(STORAGE_KEY, { strikes: 0, blockedUntil: null });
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

// Records a strike and returns the new state (with blockedUntil set per the
// escalation ladder). A self-harm strike doesn't escalate the timeout the
// same way — it's about getting the person to Support, not punishing them.
export async function recordStrike(category: ModCategory): Promise<ModState> {
  const prev = await getModState();
  if (category === 'selfharm') {
    const next = { strikes: prev.strikes, blockedUntil: prev.blockedUntil };
    await setJSON(STORAGE_KEY, next);
    return next;
  }
  const strikes = prev.strikes + 1;
  const delay = ESCALATION_MS[Math.min(strikes, ESCALATION_MS.length - 1)];
  const blockedUntil = delay > 0 ? Date.now() + delay : null;
  const next = { strikes, blockedUntil };
  await setJSON(STORAGE_KEY, next);
  return next;
}
