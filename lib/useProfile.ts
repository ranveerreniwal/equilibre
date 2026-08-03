// ============================================================================
// lib/useProfile.ts — the app's read model for the signed-in user.
// ----------------------------------------------------------------------------
// A lightweight hook that loads the current user's profile (name, XP, streak,
// account type, ban state) plus the set of calendar days the current streak
// covers, for the Home screen's month calendar.
// Screens call useProfile() to render; call refresh() after any action that
// changes XP/streak so the UI stays in sync with the server-authoritative data.
//
// XP and streak are NEVER computed on the client — we only READ them here. All
// mutations go through the RPC functions (award_xp/spend_xp/purchase_item).
// ============================================================================

import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { recordXp } from './levelUpBus';

export interface Profile {
  id: string;
  displayName: string;
  accountType: 'adult' | 'minor';
  linkMode: 'linked' | 'independent' | null;
  xp: number;
  petals: number;
  streak: number;
  lastStreakDay: string | null; // 'YYYY-MM-DD'; null if streak has never been bumped
  communityBanned: boolean;
  banReason: string | null;
  focusAreas: string[] | null; // null = onboarding not completed yet
  preBreakStreak: number | null; // non-null only while a repair offer is live
  streakBrokenAt: string | null; // ISO timestamp; repair window is 48h from this
  dataCollectionConsentedAt: string | null; // null = needs the re-consent gate (lib/DataConsentGate.tsx)
  aiDataConsent: boolean | null; // null/false = AI routes use their non-AI fallback (lib/aiConsent.ts)
  activePetId: string | null; // null = hasn't hatched/chosen a pet yet (lib/petSystem/petStore.ts)
}

export interface ProfileState {
  profile: Profile | null;
  streakDays: Set<string>;   // 'YYYY-MM-DD' strings the current streak run covers
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

// Turn a timestamptz into a local 'YYYY-MM-DD' key.
export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// The `streak` count of consecutive calendar days ending at `lastStreakDay`
// (inclusive) — the exact days bump_streak() has credited, so the calendar's
// fill matches the number next to it instead of an unrelated activity log.
function computeStreakDays(streak: number, lastStreakDay: string | null): Set<string> {
  const days = new Set<string>();
  if (!lastStreakDay || streak <= 0) return days;
  const last = new Date(`${lastStreakDay}T00:00:00`);
  for (let i = 0; i < streak; i++) {
    const d = new Date(last);
    d.setDate(d.getDate() - i);
    days.add(dayKey(d));
  }
  return days;
}

export function useProfile(): ProfileState {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [streakDays, setStreakDays] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) {
      setProfile(null);
      setLoading(false);
      return;
    }

    // Profile row (RLS: self-read).
    const { data: p, error: pErr } = await supabase
      .from('profiles')
      .select('id, display_name, account_type, link_mode, xp, petals, streak, last_streak_day, community_banned, ban_reason, focus_areas, pre_break_streak, streak_broken_at, data_collection_consented_at, ai_data_consent, active_pet_id')
      .eq('id', uid)
      .single();

    if (pErr) {
      setError(pErr.message);
      setLoading(false);
      return;
    }

    // Seeds the level-up cache on the very first fetch (never false-triggers
    // for XP the user already had) and keeps it synced on every later
    // refresh — see lib/levelUpBus.ts for why this lives outside React state.
    recordXp(p.xp);

    setProfile({
      id: p.id,
      displayName: p.display_name,
      accountType: p.account_type,
      linkMode: p.link_mode,
      xp: p.xp,
      petals: p.petals,
      streak: p.streak,
      lastStreakDay: p.last_streak_day,
      communityBanned: p.community_banned,
      banReason: p.ban_reason,
      focusAreas: p.focus_areas,
      preBreakStreak: p.pre_break_streak,
      streakBrokenAt: p.streak_broken_at,
      dataCollectionConsentedAt: p.data_collection_consented_at,
      aiDataConsent: p.ai_data_consent,
      activePetId: p.active_pet_id,
    });
    setStreakDays(computeStreakDays(p.streak, p.last_streak_day));

    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { profile, streakDays, loading, error, refresh };
}
