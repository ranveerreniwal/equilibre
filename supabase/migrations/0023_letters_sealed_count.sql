-- ============================================================================
-- Équilibre — Fix lettersSealed Badge Stat (Migration 0023)
-- ----------------------------------------------------------------------------
-- lib/actions.ts's loadBadgeStats() selects future_letters directly for a
-- head-count — but that table has had no SELECT policy at all since
-- migration 0012 (the seal-bypass fix). Under RLS default-deny this silently
-- returns count: 0, not an error, so every user's lettersSealed badge stat
-- has permanently read 0 regardless of how many letters they've sealed.
--
-- Fix: a tiny SECURITY DEFINER function, same pattern as my_letters() —
-- count only, no body/content exposed, so it doesn't reopen the seal.
-- ============================================================================

create or replace function public.letters_sealed_count()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.future_letters where user_id = auth.uid();
$$;
grant execute on function public.letters_sealed_count() to authenticated;
