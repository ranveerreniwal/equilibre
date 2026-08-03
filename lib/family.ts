// ============================================================================
// lib/family.ts — guardian/child linking + consent + location.
// ----------------------------------------------------------------------------
// Adult side: generate guardian codes, list linked dependents, read a shared
// child's latest location (only returns data if the child consented).
// Child side: view their guardian link and toggle the share_* consent flags,
// which is the ONLY control over what a guardian can see.
// ============================================================================

import * as Crypto from 'expo-crypto';
import { supabase } from './supabase';
import { apiGet } from './api';

export interface Dependent {
  linkId: string;
  childId: string;
  displayName: string;
  shareStreak: boolean;
  shareCheckins: boolean;
  shareLocation: boolean;
  streak?: number;
  screenGoalMinutes: number | null;
  bedtime: string | null; // 'HH:MM:SS'
  requireDeepFocusDaily: boolean;
}

// ---- Guardian: set parental settings on a linked child (migration 0009) --
export async function setParentalSettings(
  linkId: string,
  patch: Partial<{ screen_goal_minutes: number | null; bedtime: string | null; require_deep_focus_daily: boolean }>,
): Promise<boolean> {
  const { error } = await supabase.from('guardian_links').update(patch).eq('id', linkId);
  return !error;
}

// Excludes look-alike characters (0/O, 1/I/L) so a code read aloud or
// copied by hand isn't ambiguous.
const UNAMBIGUOUS_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// H-02 (security audit): Math.random() is not cryptographically secure —
// with only ~810K possible codes (30^4), a predictable PRNG state would
// make guardian codes (which link to a minor's account) computable rather
// than needing real brute force. expo-crypto's getRandomValues backs onto
// the platform's real CSPRNG.
function randomUnambiguousChars(len: number): string {
  const bytes = Crypto.getRandomValues(new Uint8Array(len));
  let out = '';
  for (let i = 0; i < len; i++) out += UNAMBIGUOUS_CHARS[bytes[i] % UNAMBIGUOUS_CHARS.length];
  return out;
}

// ---- Adult: generate a guardian code -------------------------------------
export async function generateCode(childLabel: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const { data: auth } = await supabase.auth.getUser();
  const id = auth?.user?.id;
  if (!id) return { ok: false, error: 'Not signed in.' };

  // Generate an EQ + 4-char code. Retry on collision.
  // L-10 (security audit): 3 attempts was needlessly tight for a ~810K-code
  // space — raised so a crowded table doesn't return a false "try again"
  // to a guardian well before real exhaustion.
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = 'EQ' + randomUnambiguousChars(4);
    if (!/^EQ[A-Z0-9]{4}$/.test(code)) continue;
    const { error } = await supabase.from('guardian_codes').insert({
      code, guardian_id: id, child_label: childLabel || null,
    });
    if (!error) return { ok: true, code };
    if (!error.message.includes('duplicate')) return { ok: false, error: error.message };
  }
  return { ok: false, error: 'Could not generate a unique code, try again.' };
}

// ---- Adult: list dependents ----------------------------------------------
// Child names/streaks come from guardian_visible_children() (migration 0007),
// a SECURITY DEFINER function that returns ONLY display_name + streak — never
// xp or anything else — rather than a raw join against profiles, which RLS
// can't column-restrict.
export async function listDependents(): Promise<Dependent[]> {
  const { data: auth } = await supabase.auth.getUser();
  const id = auth?.user?.id;
  if (!id) return [];

  const [{ data: links }, { data: visible }] = await Promise.all([
    supabase
      .from('guardian_links')
      .select('id, child_id, share_streak, share_checkins, share_location, screen_goal_minutes, bedtime, require_deep_focus_daily')
      .eq('guardian_id', id),
    supabase.rpc('guardian_visible_children'),
  ]);

  const byChild = new Map<string, any>((visible ?? []).map((v: any) => [v.child_id, v]));

  return (links ?? []).map((l: any) => {
    const v = byChild.get(l.child_id);
    return {
      linkId: l.id,
      childId: l.child_id,
      displayName: v?.display_name ?? 'Dependent',
      shareStreak: l.share_streak,
      shareCheckins: l.share_checkins,
      shareLocation: l.share_location,
      streak: l.share_streak ? v?.streak : undefined,
      screenGoalMinutes: l.screen_goal_minutes,
      bedtime: l.bedtime,
      requireDeepFocusDaily: l.require_deep_focus_daily,
    };
  });
}

export async function getChildLocation(childId: string): Promise<{ shared: boolean; lat?: number; lng?: number; capturedAt?: string }> {
  const res = await apiGet<{ shared: boolean; location?: { lat: number; lng: number; captured_at: string } }>(
    `/api/location?childId=${encodeURIComponent(childId)}`,
  );
  if (!res?.shared || !res.location) return { shared: false };
  return { shared: true, lat: res.location.lat, lng: res.location.lng, capturedAt: res.location.captured_at };
}

// ---- Child: view + control the guardian link -----------------------------
export interface GuardianLink {
  linkId: string;
  guardianName: string;
  shareStreak: boolean;
  shareCheckins: boolean;
  shareLocation: boolean;
  screenGoalMinutes: number | null;
  bedtime: string | null;
  requireDeepFocusDaily: boolean;
}

export async function getMyGuardianLink(): Promise<GuardianLink | null> {
  const { data: auth } = await supabase.auth.getUser();
  const id = auth?.user?.id;
  if (!id) return null;

  const [{ data }, { data: guardians }] = await Promise.all([
    supabase
      .from('guardian_links')
      .select('id, share_streak, share_checkins, share_location, screen_goal_minutes, bedtime, require_deep_focus_daily')
      .eq('child_id', id)
      .maybeSingle(),
    supabase.rpc('child_visible_guardian'),
  ]);

  if (!data) return null;
  return {
    linkId: data.id,
    guardianName: guardians?.[0]?.display_name ?? 'Your guardian',
    shareStreak: data.share_streak,
    shareCheckins: data.share_checkins,
    shareLocation: data.share_location,
    screenGoalMinutes: data.screen_goal_minutes,
    bedtime: data.bedtime,
    requireDeepFocusDaily: data.require_deep_focus_daily,
  };
}

export async function updateConsent(
  linkId: string,
  patch: Partial<{ share_streak: boolean; share_checkins: boolean; share_location: boolean }>,
): Promise<boolean> {
  const { error } = await supabase.from('guardian_links').update(patch).eq('id', linkId);
  return !error;
}

// Either side of a link can end it — the links_child_or_guardian_delete RLS
// policy (migration 0002/0043) already permits this at the database level
// (child_id = auth.uid() OR guardian_id = auth.uid()); this was previously
// never exposed anywhere client-side. Turning off all three share_* flags
// only cuts data access, it doesn't remove the relationship itself — before
// this, the only way to actually sever a link was deleting the whole
// account, a real gap for a teen-safety app.
export async function unlinkGuardian(linkId: string): Promise<boolean> {
  const { error } = await supabase.from('guardian_links').delete().eq('id', linkId);
  return !error;
}

// A minor whose signup code was invalid/expired ends up with link_mode
// 'linked' but no actual guardian_links row (Phase 1 diagnosis, item 4/8) —
// this lets them retry entering a code from the Family screen instead of
// being stuck with no guardian and no way back in.
export async function redeemGuardianCode(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^EQ[A-Z0-9]{4}$/.test(code.trim().toUpperCase())) {
    return { ok: false, error: 'That guardian code doesn’t look right.' };
  }
  const { error } = await supabase.rpc('redeem_guardian_code', { p_code: code.trim().toUpperCase() });
  if (error) return { ok: false, error: error.message.replace(/^.*?:\s*/, '') };
  return { ok: true };
}
