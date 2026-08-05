-- ============================================================================
-- Équilibre migration 0063: rate limits for the 3 new AI features
-- (Conversational Journaling, Cognitive Distortion Catcher, Relationship
-- Lab) — same append-only-log + SECURITY DEFINER "remaining today" pattern
-- as every other AI route in this schema (0016, 0031, 0036). Conversational
-- Journaling and Relationship Lab are multi-turn — one row per AI call, not
-- per conversation — so their caps are set generously enough for a real
-- multi-turn exchange (a handful of real conversations a day), not just a
-- single exchange.
-- ============================================================================

create table if not exists public.conversational_journal_generations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.conversational_journal_generations enable row level security;
-- No policies at all: only SECURITY DEFINER functions ever touch this table.

create or replace function public.conversational_journal_generations_remaining_today()
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select greatest(0, 40 - count(*)::int)  -- CONVERSATIONAL_JOURNAL_DAILY_CAP = 40
  from public.conversational_journal_generations
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc');
$$;
revoke execute on function public.conversational_journal_generations_remaining_today() from public;
grant  execute on function public.conversational_journal_generations_remaining_today() to authenticated;

create or replace function public.log_conversational_journal_generation()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.conversational_journal_generations (user_id) values (auth.uid());
$$;
revoke execute on function public.log_conversational_journal_generation() from public;
grant  execute on function public.log_conversational_journal_generation() to authenticated;

create table if not exists public.distortion_catcher_generations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.distortion_catcher_generations enable row level security;

create or replace function public.distortion_catcher_generations_remaining_today()
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select greatest(0, 20 - count(*)::int)  -- DISTORTION_CATCHER_DAILY_CAP = 20
  from public.distortion_catcher_generations
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc');
$$;
revoke execute on function public.distortion_catcher_generations_remaining_today() from public;
grant  execute on function public.distortion_catcher_generations_remaining_today() to authenticated;

create or replace function public.log_distortion_catcher_generation()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.distortion_catcher_generations (user_id) values (auth.uid());
$$;
revoke execute on function public.log_distortion_catcher_generation() from public;
grant  execute on function public.log_distortion_catcher_generation() to authenticated;

create table if not exists public.relationship_lab_generations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.relationship_lab_generations enable row level security;

create or replace function public.relationship_lab_generations_remaining_today()
returns int
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select greatest(0, 40 - count(*)::int)  -- RELATIONSHIP_LAB_DAILY_CAP = 40
  from public.relationship_lab_generations
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc');
$$;
revoke execute on function public.relationship_lab_generations_remaining_today() from public;
grant  execute on function public.relationship_lab_generations_remaining_today() to authenticated;

create or replace function public.log_relationship_lab_generation()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.relationship_lab_generations (user_id) values (auth.uid());
$$;
revoke execute on function public.log_relationship_lab_generation() from public;
grant  execute on function public.log_relationship_lab_generation() to authenticated;
