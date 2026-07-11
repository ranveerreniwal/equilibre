-- ============================================================================
-- Équilibre — Challenges Table (Migration 0015)
-- ----------------------------------------------------------------------------
-- "Today's challenges" (Home screen) was entirely local/AsyncStorage — no
-- server record of what was completed, how many times, or what the user's
-- required reflection answer said (the answer was discarded, never stored
-- anywhere). Completion called award_xp('challenge') straight from the
-- client with nothing backing it: a modified client could call that RPC
-- repeatedly, up to the existing 400 XP/day global cap, with zero
-- corresponding challenge ever having existed.
--
-- This table is the real record. Division of labor matches the rest of this
-- schema: RLS here only enforces ownership for INSERT/SELECT/DELETE — there
-- is deliberately NO UPDATE policy, so completed_at/reflection/xp_awarded can
-- only ever be set by the complete_challenge() SECURITY DEFINER function
-- (added in a later migration alongside anti-farming), never by a direct
-- client UPDATE.
-- ============================================================================

create table public.challenges (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  text         text not null check (length(trim(text)) >= 3),
  source       text not null check (source in ('manual', 'ai')),
  kind         text not null default 'manual' check (kind in ('manual', 'journal', 'mood', 'breathe', 'win')),
  created_at   timestamptz not null default now(),
  completed_at timestamptz,
  reflection   jsonb,
  xp_awarded   int not null default 0
);
alter table public.challenges enable row level security;

create policy challenges_owner_insert on public.challenges
  for insert with check (user_id = auth.uid());
create policy challenges_owner_select on public.challenges
  for select using (user_id = auth.uid());
create policy challenges_owner_delete on public.challenges
  for delete using (user_id = auth.uid());

create index challenges_user_day_idx on public.challenges (user_id, created_at);
