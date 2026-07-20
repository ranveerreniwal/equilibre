-- ============================================================================
-- Équilibre — Letter Seal Enforced Server-Side + Rate Limit (Migration 0037)
-- ----------------------------------------------------------------------------
-- HIGH fix, same class of bug 0012 already fixed for the READ path.
--
-- future_letters' INSERT policy (0003) only ever checked user_id = auth.uid()
-- — it never validated body length or computed unlock_at server-side. The
-- 30-day seal and 5000-char cap this app promises ("completely inaccessible
-- until 30 days have elapsed") were only enforced in app/api/letters+api.ts,
-- which any client holding the user's own session token can bypass entirely
-- by calling supabase.from('future_letters').insert({...}) directly — e.g.
-- setting unlock_at to now() (defeating the seal) or body to an arbitrary
-- length (defeating the cap). This only affects the caller's own letter (no
-- cross-user read), but it directly contradicts the "enforced in the
-- DATABASE, not the client" guarantee 0012 already established for reads.
--
-- Fix: drop the raw INSERT policy, same as 0012 dropped the raw SELECT
-- policy, and replace it with a SECURITY DEFINER function that computes
-- unlock_at and validates body length itself, in SQL. Also adds a modest
-- daily cap (append-only log, same pattern as challenge_generations/
-- verification_question_generations) — letters+api.ts had no rate limiting
-- at all, and each letter can carry up to 5 photo uploads, so uncapped
-- sealing is also a storage-cost vector.
-- ============================================================================

drop policy if exists letters_owner_write on public.future_letters;

create table if not exists public.letter_seal_attempts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.letter_seal_attempts enable row level security;
-- No policies at all: only seal_letter() (SECURITY DEFINER) touches this table.

create or replace function public.seal_letter(p_body text, p_photo_paths text[] default '{}', p_id uuid default null)
returns table (id uuid, unlock_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user       uuid := auth.uid();
  v_body       text := trim(coalesce(p_body, ''));
  v_unlock_at  timestamptz := now() + interval '30 days';
  v_id         uuid;
  v_recent_cnt int;
  v_paths      text[];
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  if v_body = '' then raise exception 'Letter body is empty.'; end if;
  if char_length(v_body) > 5000 then raise exception 'Letter is too long (5000 char max).'; end if;

  select count(*) into v_recent_cnt
  from public.letter_seal_attempts
  where user_id = v_user and created_at >= date_trunc('day', now() at time zone 'utc');
  if v_recent_cnt >= 10 then
    raise exception 'Daily letter limit reached — try again tomorrow.';
  end if;
  insert into public.letter_seal_attempts (user_id) values (v_user);

  -- Only accept photo paths that actually live under the caller's own
  -- storage folder — storage RLS (0013) independently re-checks ownership +
  -- unlock_at at read time regardless, but there's no reason to persist a
  -- path that could never resolve to anything real for this user.
  select coalesce(array_agg(p), '{}') into v_paths
  from unnest((coalesce(p_photo_paths, '{}'))[1:5]) as p
  where p like v_user::text || '/%';

  insert into public.future_letters (id, user_id, body, unlock_at, photo_paths)
  values (coalesce(p_id, gen_random_uuid()), v_user, v_body, v_unlock_at, v_paths)
  returning future_letters.id into v_id;

  return query select v_id, v_unlock_at;
end;
$$;
grant execute on function public.seal_letter(text, text[], uuid) to authenticated;
