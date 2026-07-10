-- ============================================================================
-- Équilibre — Guardian Column Privacy (Migration 0007)
-- ----------------------------------------------------------------------------
-- profiles_guardian_read (migration 0002) granted a linked guardian ROW-LEVEL
-- access to a child's ENTIRE profiles row — including xp — even though the
-- code comments there claim "XP and journal content are never exposed to
-- guardians." RLS only gates ROWS, not columns, so nothing actually enforced
-- that promise: a guardian could query the profiles table directly for any
-- column on a linked child (e.g. via the Supabase REST API with their own
-- token, bypassing the client app entirely).
--
-- Fix: drop that policy, and replace both cross-account lookups (guardian ->
-- child name+streak, child -> guardian name) with SECURITY DEFINER functions
-- that return ONLY the specific columns each side is meant to see. Neither
-- side needs raw table access to `profiles` anymore.
-- ============================================================================

drop policy if exists profiles_guardian_read on public.profiles;

-- Guardian: name + streak of each linked child. No xp, no ban state, nothing else.
create or replace function public.guardian_visible_children()
returns table (child_id uuid, display_name text, streak int)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.streak
  from public.profiles p
  join public.guardian_links gl on gl.child_id = p.id
  where gl.guardian_id = auth.uid();
$$;

-- Child: display name of their linked guardian only.
create or replace function public.child_visible_guardian()
returns table (guardian_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name
  from public.profiles p
  join public.guardian_links gl on gl.guardian_id = p.id
  where gl.child_id = auth.uid();
$$;
