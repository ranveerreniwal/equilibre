-- ============================================================================
-- Équilibre migration 0062: expand Personal Records (gamification-coherence
-- review, Aug 2026) — the existing personal_records() (migration 0047) only
-- covered two stats (longest streak ever, best month check-ins). Everything
-- added here reads server-side ledger/content tables the same way, computed
-- fresh on read rather than stored as a high-water-mark — no new tracking to
-- keep in sync. Deliberately still scoped to server-side data only: the
-- local-only trackers (tobacco/alcohol/vaping specifics beyond checkins)
-- never leave the device, so a "longest alcohol-free run" personal record
-- isn't honestly computable here — same reasoning lib/triggerAwareSupport.ts
-- already documents for Tobacco.
--
-- CREATE OR REPLACE can't change a function's output column set — this
-- drops and recreates rather than replacing in place.
-- ============================================================================

drop function if exists public.personal_records();

create function public.personal_records()
returns table(
  longest_streak_ever int,
  best_month_checkins int,
  best_week_petals int,
  best_day_xp int,
  longest_posting_streak int
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  with days as (
    select distinct (created_at at time zone 'utc')::date as d
    from public.checkins
    where user_id = auth.uid() and goal is not null
  ),
  islands as (
    select d - (row_number() over (order by d))::int * interval '1 day' as grp
    from days
  ),
  runs as (
    select count(*) as run_len from islands group by grp
  ),
  months as (
    select date_trunc('month', created_at) as ym, count(*) as cnt
    from public.checkins
    where user_id = auth.uid() and goal is not null
    group by ym
  ),
  -- Only positive deltas count as "earned" — a week where more was spent
  -- than earned shouldn't pull this record down below zero.
  petal_weeks as (
    select date_trunc('week', created_at) as wk, sum(delta) as earned
    from public.petals_ledger
    where user_id = auth.uid() and delta > 0
    group by wk
  ),
  xp_days as (
    select (created_at at time zone 'utc')::date as d, sum(delta) as earned
    from public.xp_ledger
    where user_id = auth.uid() and delta > 0
    group by d
  ),
  -- Same islands-and-gaps pattern as the check-in streak above, applied to
  -- distinct days with at least one community post.
  post_days as (
    select distinct (created_at at time zone 'utc')::date as d
    from public.posts
    where author_id = auth.uid()
  ),
  post_islands as (
    select d - (row_number() over (order by d))::int * interval '1 day' as grp
    from post_days
  ),
  post_runs as (
    select count(*) as run_len from post_islands group by grp
  )
  select
    coalesce((select max(run_len) from runs), 0)::int,
    coalesce((select max(cnt) from months), 0)::int,
    coalesce((select max(earned) from petal_weeks), 0)::int,
    coalesce((select max(earned) from xp_days), 0)::int,
    coalesce((select max(run_len) from post_runs), 0)::int;
$$;

revoke execute on function public.personal_records() from public;
grant  execute on function public.personal_records() to authenticated;
