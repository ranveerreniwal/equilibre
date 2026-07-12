-- ============================================================================
-- Équilibre — Fix share_streak Consent Leak (Migration 0025)
-- ----------------------------------------------------------------------------
-- Phase 1 diagnosis of Batch 2 found guardian_visible_children() (migration
-- 0007) returns a linked child's real streak UNCONDITIONALLY, never checking
-- share_streak — live-verified: toggled share_streak off as the child, the
-- RPC still handed the guardian the real value. The app's own UI hides it
-- correctly client-side (lib/family.ts: `streak: l.share_streak ? v?.streak
-- : undefined`), but the RPC itself leaks it to anyone with a valid guardian
-- session who calls it directly, bypassing the client-side check entirely.
--
-- Fix: gate the returned streak on share_streak, same pattern already used
-- for checkins_guardian_read (migration 0003) via is_sharing_guardian().
-- Returns null instead of omitting the row, since display_name should still
-- be visible (a guardian always sees which children are linked) — only the
-- streak value itself is consent-gated.
--
-- No client change needed: lib/family.ts already treats a falsy/undefined
-- streak as "don't show" when share_streak is off, so this purely closes the
-- server-side gap without changing any UI behavior for the real app.
-- ============================================================================

create or replace function public.guardian_visible_children()
returns table (child_id uuid, display_name text, streak int)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name,
         case when gl.share_streak then p.streak else null end as streak
  from public.profiles p
  join public.guardian_links gl on gl.child_id = p.id
  where gl.guardian_id = auth.uid();
$$;
