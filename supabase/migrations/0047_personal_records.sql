-- Equilibre migration 0047: personal records
-- ----------------------------------------------------------------------------
-- Duolingo splits achievements into fixed Awards (same milestone for
-- everyone) and Personal Records (your own bests) — badges.ts's 22 badges
-- are all Awards. This adds the second category, computed on read rather
-- than stored as a high-water-mark column: `checkins` already holds full
-- history, so "longest streak ever" (gaps-and-islands over distinct
-- check-in days) and "best month ever" are both derivable straight from it,
-- no new tracking to keep in sync or drift out of sync with `profiles.streak`.
-- ----------------------------------------------------------------------------

create or replace function public.personal_records()
returns table(longest_streak_ever int, best_month_checkins int)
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
  )
  select
    coalesce((select max(run_len) from runs), 0)::int,
    coalesce((select max(cnt) from months), 0)::int;
$$;

revoke execute on function public.personal_records() from public;
grant execute on function public.personal_records() to authenticated;
