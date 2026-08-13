-- ============================================================================
-- Équilibre migration 0081: Ambient Social Proof — a quiet, real "community
-- pulse" stat for Home ("N moments of focus shared today").
-- ----------------------------------------------------------------------------
-- Deliberately aggregate-only, same anonymity posture as post_like_counts()
-- (0026) — this returns a single count across ALL users for today, never a
-- per-user breakdown, so it can't be used to infer anything about any one
-- person's activity. "Moments of focus" = today's real check-ins + real
-- completed challenges, UTC day (matches this function's own simplicity;
-- being off by a few hours around midnight for some timezones doesn't matter
-- for a quiet ambient number, unlike streak-day boundaries elsewhere which
-- take a real per-user tz offset for exactly that reason).
-- ============================================================================

create or replace function public.community_pulse_today()
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    (select count(*) from public.checkins where created_at >= date_trunc('day', now()))::int
    + (select count(*) from public.challenges where completed_at >= date_trunc('day', now()))::int;
$$;

revoke execute on function public.community_pulse_today() from public;
grant  execute on function public.community_pulse_today() to authenticated;
