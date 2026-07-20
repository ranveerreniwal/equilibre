-- ============================================================================
-- Équilibre — Column-Grant-Based Protection for profiles (Migration 0035)
-- ----------------------------------------------------------------------------
-- Two problems found auditing protect_server_columns():
--
-- 1. CRITICAL, unverified without live DB access: the trigger's only gate is
--       if current_user is distinct from session_user then return new; end if;
--    which assumes ordinary client REST calls have current_user = session_user
--    and only SECURITY DEFINER functions differ. Under Supabase's standard
--    PostgREST architecture, PostgREST connects as a single `authenticator`
--    role and does SET ROLE authenticated per request — meaning current_user
--    ('authenticated') already differs from session_user ('authenticator')
--    for EVERY authenticated call, not just internal function calls. If that
--    holds here, the early-return fires unconditionally and this trigger has
--    never actually blocked anything: a client could PATCH /profiles?id=eq.
--    <self> with {"xp": 999999999, ...} directly. This migration stops
--    depending on that check to matter and adds a mechanism that's correct
--    regardless of PostgREST's internal role behavior: Postgres column-level
--    privileges. A SECURITY DEFINER function runs with its OWNER's
--    privileges (full table access), never the caller's — so revoking
--    column UPDATE from `authenticated` blocks direct REST calls while
--    leaving every existing award_xp()/bump_streak()/claim_reflection_
--    streak()/record_pdf_download() call working exactly as before, with no
--    dependency on session-role internals.
--
-- 2. CONFIRMED REGRESSION: migration 0027's CREATE OR REPLACE FUNCTION
--    protect_server_columns() added last_pdf_download_at to the guarded list
--    but silently dropped reflection_streak_claimed_at, which 0020 had
--    protected. Since then, a client could PATCH profiles.
--    reflection_streak_claimed_at directly (e.g. to null or an old date) and
--    call claim_reflection_streak() repeatedly, farming 100 petals on demand
--    instead of once per 7 days. Restored below, plus link_mode — which was
--    never protected in any version of this trigger, letting a linked minor
--    (or, combined with finding #1, anyone) flip their own account_type/
--    link_mode pair to self-escalate to an unlinked adult account.
--
-- The trigger is kept as defense-in-depth (harmless either way) but the
-- column grant below is the real, verifiable-by-inspection protection.
-- ============================================================================

-- Revoke whatever whole-table UPDATE privilege Supabase's project bootstrap
-- granted `authenticated` by default (never narrowed by any prior migration
-- here — confirmed no explicit GRANT/REVOKE on profiles exists before this),
-- then re-grant UPDATE only on the columns a client has a real reason to set
-- directly. Every server-authoritative column is simply left out.
revoke update on public.profiles from authenticated;
grant update (display_name, birth_year, focus_areas, community_alias, updated_at)
  on public.profiles to authenticated;

create or replace function public.protect_server_columns()
returns trigger language plpgsql as $$
begin
  if current_user is distinct from session_user then
    return new; -- SECURITY DEFINER context (award_xp, bump_streak, etc.) — trusted
  end if;
  if new.xp is distinct from old.xp
     or new.petals is distinct from old.petals
     or new.streak is distinct from old.streak
     or new.community_banned is distinct from old.community_banned
     or new.account_type is distinct from old.account_type
     or new.link_mode is distinct from old.link_mode
     or new.reflection_streak_claimed_at is distinct from old.reflection_streak_claimed_at
     or new.last_pdf_download_at is distinct from old.last_pdf_download_at
     or new.last_streak_day is distinct from old.last_streak_day then
    raise exception 'Protected columns (xp, petals, streak, community_banned, account_type, link_mode, reflection_streak_claimed_at, last_pdf_download_at, last_streak_day) cannot be modified by clients.';
  end if;
  return new;
end;
$$;
alter function public.protect_server_columns() set search_path = public, pg_temp;
