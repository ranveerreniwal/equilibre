-- ============================================================================
-- Équilibre — Rate Limits for journal-prompt / weekly-reflection (Migration 0036)
-- ----------------------------------------------------------------------------
-- HIGH fix. verification-questions (0031) already gates its Claude call
-- behind a DB-enforced daily cap; journal-prompt and weekly-reflection never
-- got the same treatment, so a script holding one valid session token could
-- call either in a tight loop for an unbounded Anthropic bill (both are
-- plain authenticated GET routes with no other gate).
--
-- Same append-only-log + SECURITY DEFINER "remaining today" pattern as
-- challenge_generations (0016) and verification_question_generations (0031).
-- Caps are generous relative to real usage (each route is meant to be hit a
-- handful of times a day at most from normal screen opens) but bound the
-- worst case. Both routes already have a non-AI fallback for "AI not
-- configured" — hitting the cap reuses that exact same fallback path, so
-- there's no new error state for the client to handle.
-- ============================================================================

create table if not exists public.journal_prompt_generations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.journal_prompt_generations enable row level security;
-- No policies at all: only SECURITY DEFINER functions ever touch this table.

create or replace function public.journal_prompt_generations_remaining_today()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, 20 - count(*)::int)  -- JOURNAL_PROMPT_DAILY_CAP = 20
  from public.journal_prompt_generations
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc');
$$;
grant execute on function public.journal_prompt_generations_remaining_today() to authenticated;

create or replace function public.log_journal_prompt_generation()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.journal_prompt_generations (user_id) values (auth.uid());
$$;
grant execute on function public.log_journal_prompt_generation() to authenticated;

create table if not exists public.weekly_reflection_generations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.weekly_reflection_generations enable row level security;

create or replace function public.weekly_reflection_generations_remaining_today()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, 10 - count(*)::int)  -- WEEKLY_REFLECTION_DAILY_CAP = 10
  from public.weekly_reflection_generations
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc');
$$;
grant execute on function public.weekly_reflection_generations_remaining_today() to authenticated;

create or replace function public.log_weekly_reflection_generation()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.weekly_reflection_generations (user_id) values (auth.uid());
$$;
grant execute on function public.log_weekly_reflection_generation() to authenticated;
