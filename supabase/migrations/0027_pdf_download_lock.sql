-- ============================================================================
-- Équilibre — server-side weekly-report PDF re-download lock (Migration 0027)
-- ----------------------------------------------------------------------------
-- The 3-day re-download lock (lib/pdf.ts) was previously enforced only via a
-- local AsyncStorage timestamp (PDF_LOCK_KEY) — trivially bypassed by
-- clearing local storage or reinstalling. This moves the source of truth to
-- profiles.last_pdf_download_at, written ONLY by the new
-- record_pdf_download() SECURITY DEFINER RPC, which itself re-checks the
-- 3-day window server-side and raises if still locked — so the lock holds
-- even against a client that skips straight to calling the RPC with a
-- tampered local clock.
--
-- Reading the timestamp needs no new RPC: profiles_self_read (0002) is a
-- row-level policy, not column-restricted, so a normal
-- `select last_pdf_download_at from profiles where id = auth.uid()` already
-- works for showing "available again in Xh" on screen load.
-- ============================================================================

alter table public.profiles
  add column if not exists last_pdf_download_at timestamptz;

-- ----------------------------------------------------------------------------
-- 1. Protect the column the same way xp/petals/streak/etc. already are:
-- direct client writes are blocked, SECURITY DEFINER writes (current_user
-- distinct from session_user) pass through. Re-declares the full existing
-- check list from 0019 plus the new column — nothing else changes.
-- ----------------------------------------------------------------------------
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
     or new.last_pdf_download_at is distinct from old.last_pdf_download_at then
    raise exception 'Protected columns (xp, petals, streak, community_banned, account_type, last_pdf_download_at) cannot be modified by clients.';
  end if;
  return new;
end;
$$;
alter function public.protect_server_columns() set search_path = public, pg_temp;

-- ----------------------------------------------------------------------------
-- 2. record_pdf_download() — call right after a PDF is actually generated.
-- Re-checks the 3-day window against the real server row (not whatever the
-- client believes its local lock state is) and raises a clear error with the
-- exact remaining time if still locked, so exportWeeklyPdf() can show it.
-- ----------------------------------------------------------------------------
create or replace function public.record_pdf_download()
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_last timestamptz;
  v_remaining interval;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select last_pdf_download_at into v_last from public.profiles where id = v_user;

  if v_last is not null and now() - v_last < interval '3 days' then
    v_remaining := (v_last + interval '3 days') - now();
    raise exception 'PDF_LOCKED:%', extract(epoch from v_remaining)::bigint;
  end if;

  update public.profiles set last_pdf_download_at = now() where id = v_user;
  return now();
end;
$$;

revoke execute on function public.record_pdf_download() from public;
grant  execute on function public.record_pdf_download() to authenticated;
