-- ============================================================================
-- Équilibre — 7-Day Reflection Streak Reward (Migration 0020)
-- ----------------------------------------------------------------------------
-- Logging a journal entry AND a win on 7 straight real calendar days grants
-- 100 Petals, server-verified: claim_reflection_streak() queries
-- journal_entries/wins directly for each of the last 7 UTC days rather than
-- trusting any client-reported streak state (the gap flagged in the
-- gamification audit re: bump_streak not itself re-verifying a checkin
-- exists — this reward doesn't repeat that; it checks real content rows).
--
-- One grant per non-overlapping 7-day window: profiles.reflection_streak_
-- claimed_at (a new protected column, same protection as xp/petals/streak)
-- records the last claim date, and a new claim is only allowed once at
-- least 7 days have passed since it — so the SAME 7 qualifying days can't be
-- claimed twice, and the earliest a second claim can land is exactly one
-- fresh 7-day window later.
-- ============================================================================

alter table public.profiles add column if not exists reflection_streak_claimed_at date;

create or replace function public.protect_server_columns()
returns trigger language plpgsql as $$
begin
  if current_user is distinct from session_user then
    return new;
  end if;
  if new.xp is distinct from old.xp
     or new.petals is distinct from old.petals
     or new.streak is distinct from old.streak
     or new.community_banned is distinct from old.community_banned
     or new.account_type is distinct from old.account_type
     or new.reflection_streak_claimed_at is distinct from old.reflection_streak_claimed_at then
    raise exception 'Protected columns (xp, petals, streak, community_banned, account_type, reflection_streak_claimed_at) cannot be modified by clients.';
  end if;
  return new;
end;
$$;

create or replace function public.claim_reflection_streak()
returns int -- Petals granted (0 if not eligible yet, or already claimed this window)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_last_claim date;
  v_day date;
  v_qualifies boolean := true;
  v_i int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select reflection_streak_claimed_at into v_last_claim from public.profiles where id = v_user;
  if v_last_claim is not null and v_today - v_last_claim < 7 then
    return 0;
  end if;

  for v_i in 0..6 loop
    v_day := v_today - v_i;
    if not exists (
      select 1 from public.wins
      where user_id = v_user and (created_at at time zone 'utc')::date = v_day
    ) or not exists (
      select 1 from public.journal_entries
      where user_id = v_user and (created_at at time zone 'utc')::date = v_day
    ) then
      v_qualifies := false;
      exit;
    end if;
  end loop;

  if not v_qualifies then
    return 0;
  end if;

  update public.profiles set reflection_streak_claimed_at = v_today where id = v_user;
  insert into public.petals_ledger (user_id, delta, reason) values (v_user, 100, 'reflection_streak_7');
  update public.profiles set petals = petals + 100 where id = v_user;

  return 100;
end;
$$;
grant execute on function public.claim_reflection_streak() to authenticated;
