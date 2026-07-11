-- ============================================================================
-- Équilibre — Letter Seal Fix (Migration 0012)
-- ----------------------------------------------------------------------------
-- future_letters (migration 0003) claims in its own comment that "the seal is
-- enforced server-side" and app/api/letters+api.ts claims a locked letter
-- "genuinely can't be read early" — but letters_owner_read grants row-level
-- SELECT with no unlock_at condition:
--
--   create policy letters_owner_read on public.future_letters
--     for select using (user_id = auth.uid());
--
-- RLS only gates rows, not which columns/when — the exact bug already fixed
-- once for profiles in 0007_guardian_column_privacy.sql. The API route's
-- Supabase client runs as the caller's own JWT (see backend/lib/authed.ts),
-- which is the SAME token the app already holds via supabase.auth.getSession()
-- — so any client (not just the API route) can call
-- `supabase.from('future_letters').select('body')` directly and read a
-- letter's real body immediately after sealing it, 30 days early.
--
-- Fix, same pattern as 0007: drop the row policy entirely so the table has NO
-- direct read path, and replace it with a SECURITY DEFINER function that
-- masks body itself, in SQL, before any row leaves the database.
-- ============================================================================

drop policy if exists letters_owner_read on public.future_letters;

create or replace function public.my_letters()
returns table (id uuid, created_at timestamptz, unlock_at timestamptz, unlocked boolean, body text)
language sql stable security definer set search_path = public as $$
  select
    fl.id,
    fl.created_at,
    fl.unlock_at,
    fl.unlock_at <= now() as unlocked,
    case when fl.unlock_at <= now() then fl.body else null end as body
  from public.future_letters fl
  where fl.user_id = auth.uid()
  order by fl.created_at desc;
$$;
grant execute on function public.my_letters() to authenticated;
