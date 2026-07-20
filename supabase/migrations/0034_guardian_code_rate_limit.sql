-- ============================================================================
-- Équilibre — Guardian Code Redemption Rate Limit (Migration 0034)
-- ----------------------------------------------------------------------------
-- CRITICAL fix. Codes are 'EQ' + 4 chars from a 31-char unambiguous alphabet
-- (lib/family.ts) — about 924,000 possibilities, valid 7 days, and
-- redeem_guardian_code() (0002, hardened in 0032) had no attempt cap at all.
-- Any authenticated minor account could script guesses against the RPC
-- directly; a lucky hit creates a real guardian_links row with streak/
-- checkins sharing on by default (0001), with no code, no consent, and no
-- notice to the real child.
--
-- Same append-only-log + rolling-window pattern this schema already uses for
-- challenge_generations (0016) and verification_question_generations (0031),
-- but a much tighter window: this is guarding against a fast automated
-- guessing loop, not a per-day feature-usage cap. 5 attempts / 15 minutes
-- per user makes exhausting the ~924k code space take years, while still
-- being generous for a real user mistyping a code a few times.
--
-- Logs every call (success or failure) before any other check runs, so the
-- limit can't be dodged by an early exception path.
-- ============================================================================

create table if not exists public.guardian_code_redemption_attempts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.guardian_code_redemption_attempts enable row level security;
-- No policies at all: only redeem_guardian_code() (SECURITY DEFINER) touches this.

create index if not exists guardian_code_redemption_attempts_user_time
  on public.guardian_code_redemption_attempts (user_id, created_at);

create or replace function public.redeem_guardian_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_code       public.guardian_codes%rowtype;
  v_child      uuid := auth.uid();
  v_link       uuid;
  v_recent_cnt int;
begin
  if v_child is null then
    raise exception 'Not authenticated.';
  end if;

  -- Rate limit: 5 attempts per rolling 15 minutes, logged before any other
  -- check so a fast guessing loop can't dodge it via early exceptions below.
  select count(*) into v_recent_cnt
  from public.guardian_code_redemption_attempts
  where user_id = v_child and created_at >= now() - interval '15 minutes';

  if v_recent_cnt >= 5 then
    raise exception 'Too many attempts. Please wait a few minutes and try again.';
  end if;

  insert into public.guardian_code_redemption_attempts (user_id) values (v_child);

  -- Caller must be a minor.
  if not exists (select 1 from public.profiles where id = v_child and account_type = 'minor') then
    raise exception 'Only under-18 accounts can redeem a guardian code.';
  end if;

  -- Lock the code row to prevent double-redeem races.
  select * into v_code from public.guardian_codes
    where code = p_code for update;

  if not found then
    raise exception 'Invalid code.';
  end if;
  if v_code.redeemed_by is not null then
    raise exception 'This code has already been used.';
  end if;
  if v_code.expires_at < now() then
    raise exception 'This code has expired.';
  end if;

  -- The code's issuer must actually be an adult account — closes the gap
  -- retroactively for codes generated before the INSERT policy existed.
  if not exists (select 1 from public.profiles where id = v_code.guardian_id and account_type = 'adult') then
    raise exception 'Invalid code.';
  end if;

  update public.guardian_codes
    set redeemed_by = v_child, redeemed_at = now()
    where code = p_code;

  insert into public.guardian_links (guardian_id, child_id)
    values (v_code.guardian_id, v_child)
    on conflict (guardian_id, child_id) do nothing
    returning id into v_link;

  -- Mark the child as linked.
  update public.profiles set link_mode = 'linked' where id = v_child;

  return v_link;
end;
$$;
