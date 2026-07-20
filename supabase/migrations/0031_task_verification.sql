-- ============================================================================
-- Équilibre — Task Verification Questions: rate limit + goal reflections (0031)
-- ----------------------------------------------------------------------------
-- Backs the new AI-generated (with template fallback) task-verification
-- questionnaire that replaces (a) the generic fixed helped/feel reflection on
-- Challenges and (b) Study goals' photo-capture "honor system" check.
--
-- 1. verification_question_generations — an append-only log of question-
--    generation attempts (same shape/pattern as challenge_generations,
--    0016), shared by BOTH Challenges and Study goals since it's the same
--    underlying resource (a Claude call). Logged BEFORE the AI is called, so
--    a retry loop can't dodge the cap even if every call errors.
--
-- 2. goal_reflections — Study goals have no server row at all today
--    (StudyGoal lives in local AsyncStorage; only its XP award touches the
--    server, via award_study_xp). This table exists purely so the honest
--    verification answers have somewhere durable to live for the weekly
--    report to read later — it does NOT gate XP or completion itself
--    (that stays exactly as it is today, client-side/local, on the same
--    honor-system basis Study goals have always used). goal_text is
--    denormalized (not a foreign key) because there is no server-side goal
--    row to reference.
--
-- Neither of these changes anything about Challenges' existing
-- complete_challenge() (0017) — it already requires a non-empty reflection
-- jsonb and only checks presence, never shape, so the new richer
-- question/answer payload needs no server-side change there at all.
-- ============================================================================

create table if not exists public.verification_question_generations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.verification_question_generations enable row level security;
-- No policies at all: only SECURITY DEFINER functions ever touch this table.

create or replace function public.verification_question_generations_remaining_today()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, 40 - count(*)::int)  -- VERIFICATION_QUESTIONS_DAILY_CAP = 40 (the one place to change this)
  from public.verification_question_generations
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc');
$$;
grant execute on function public.verification_question_generations_remaining_today() to authenticated;

create or replace function public.log_verification_question_generation()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.verification_question_generations (user_id) values (auth.uid());
$$;
grant execute on function public.log_verification_question_generation() to authenticated;

create table if not exists public.goal_reflections (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  goal_text  text not null check (length(trim(goal_text)) >= 1),
  answers    jsonb not null,
  source     text not null check (source in ('ai', 'template', 'skipped')),
  created_at timestamptz not null default now()
);
alter table public.goal_reflections enable row level security;

drop policy if exists goal_reflections_owner_select on public.goal_reflections;
create policy goal_reflections_owner_select on public.goal_reflections
  for select using (user_id = auth.uid());

create index if not exists goal_reflections_user_day_idx on public.goal_reflections (user_id, created_at);

-- Insert-only via SECURITY DEFINER, no direct INSERT policy — same
-- no-raw-write convention as challenges (0015).
create or replace function public.save_goal_reflection(p_goal_text text, p_answers jsonb, p_source text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_source not in ('ai', 'template', 'skipped') then
    raise exception 'Invalid source.';
  end if;
  if length(trim(p_goal_text)) < 1 then
    raise exception 'Goal text is required.';
  end if;
  insert into public.goal_reflections (user_id, goal_text, answers, source)
  values (auth.uid(), trim(p_goal_text), coalesce(p_answers, '{}'::jsonb), p_source)
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.save_goal_reflection(text, jsonb, text) to authenticated;
