// ============================================================================
// lib/useProfile.ts — the app's read model for the signed-in user.
// ----------------------------------------------------------------------------
// A lightweight hook that loads the current user's profile (name, XP, streak,
// account type, ban state) plus a set of "active days" used by the heatmap.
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
  communityBanned: boolean;
  banReason: string | null;
  focusAreas: string[] | null; // null = onboarding not completed yet
  preBreakStreak: number | null; // non-null only while a repair offer is live
  streakBrokenAt: string | null; // ISO timestamp; repair window is 48h from this
}

export interface ProfileState {
  profile: Profile | null;
  activeDays: Set<string>;   // 'YYYY-MM-DD' strings with any logged activity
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

export function useProfile(): ProfileState {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activeDays, setActiveDays] = useState<Set<string>>(new Set());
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
      .select('id, display_name, account_type, link_mode, xp, petals, streak, community_banned, ban_reason, focus_areas, pre_break_streak, streak_broken_at')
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
      communityBanned: p.community_banned,
      banReason: p.ban_reason,
      focusAreas: p.focus_areas,
      preBreakStreak: p.pre_break_streak,
      streakBrokenAt: p.streak_broken_at,
    });

    // Activity for the heatmap: union of check-in + win + journal days over the
    // last ~370 days. We only need the dates, so select created_at and fold to
    // day keys. Each query is owner-scoped by RLS.
    const since = new Date(Date.now() - 370 * 24 * 3600 * 1000).toISOString();
    const [checkins, wins, journal] = await Promise.all([
      supabase.from('checkins').select('created_at').gte('created_at', since),
      supabase.from('wins').select('created_at').gte('created_at', since),
      supabase.from('journal_entries').select('created_at').gte('created_at', since),
    ]);

    const days = new Set<string>();
    for (const row of checkins.data ?? []) days.add(dayKey(new Date(row.created_at)));
    for (const row of wins.data ?? []) days.add(dayKey(new Date(row.created_at)));
    for (const row of journal.data ?? []) days.add(dayKey(new Date(row.created_at)));
    setActiveDays(days);

    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { profile, activeDays, loading, error, refresh };
}
