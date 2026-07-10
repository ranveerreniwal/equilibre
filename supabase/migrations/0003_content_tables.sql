-- ============================================================================
-- Équilibre — Content Tables (Migration 0003)
-- ----------------------------------------------------------------------------
-- Wellness data. Two privacy tiers:
--   PRIVATE (journal, letters, values)  -> owner-only. No guardian access ever.
--   SHAREABLE (checkins, streak, location) -> owner + guardian IF the child's
--       corresponding share_* flag is true.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- checkins — the 60-second daily check-in (mood 1-10, one goal, one sentence)
-- SHAREABLE via share_checkins.
-- ----------------------------------------------------------------------------
create table public.checkins (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  mood        int not null check (mood between 1 and 10),
  goal        text,
  reflection  text,
  created_at  timestamptz not null default now()
);
alter table public.checkins enable row level security;

create policy checkins_owner_all on public.checkins
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy checkins_guardian_read on public.checkins
  for select using (public.is_sharing_guardian(user_id, 'checkins'));

-- ----------------------------------------------------------------------------
-- journal_entries — PRIVATE. Never visible to a guardian. Crisis flag is set
-- locally by the client; it does not change visibility, only UI.
-- ----------------------------------------------------------------------------
create table public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  body        text not null,
  crisis_flag boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.journal_entries enable row level security;

-- Owner-only. There is deliberately NO guardian policy here.
create policy journal_owner_all on public.journal_entries
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- wins — the Wins Jar. PRIVATE (owner-only).
-- ----------------------------------------------------------------------------
create table public.wins (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  text        text not null,
  created_at  timestamptz not null default now()
);
alter table public.wins enable row level security;
create policy wins_owner_all on public.wins
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- values_statements — the "My Values & Why" screen. PRIVATE, one per user.
-- ----------------------------------------------------------------------------
create table public.values_statements (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  body        text not null,
  updated_at  timestamptz not null default now()
);
alter table public.values_statements enable row level security;
create policy values_owner_all on public.values_statements
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- future_letters — "Letter to future me". PRIVATE. Sealed until unlock_at.
-- The seal is enforced server-side: a row is not returned before unlock_at.
-- ----------------------------------------------------------------------------
create table public.future_letters (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  body        text not null,
  created_at  timestamptz not null default now(),
  unlock_at   timestamptz not null
);
alter table public.future_letters enable row level security;

-- Owner can always INSERT; can SELECT only sealed metadata vs unlocked body via
-- the API. At the RLS level we allow owner select; the API masks the body until
-- unlock_at (see backend/lib/letters.ts). Owner may delete their own letters.
create policy letters_owner_write on public.future_letters
  for insert with check (user_id = auth.uid());
create policy letters_owner_read on public.future_letters
  for select using (user_id = auth.uid());
create policy letters_owner_delete on public.future_letters
  for delete using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- child_locations — live GPS. SHAREABLE via share_location ONLY.
-- Off by default. The child writes; a sharing guardian may read the latest.
-- We keep a short history and prune aggressively.
-- ----------------------------------------------------------------------------
create table public.child_locations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  lat         double precision not null,
  lng         double precision not null,
  accuracy_m  double precision,
  captured_at timestamptz not null default now()
);
alter table public.child_locations enable row level security;

-- Child writes their own location.
create policy loc_owner_write on public.child_locations
  for insert with check (user_id = auth.uid());
create policy loc_owner_read on public.child_locations
  for select using (user_id = auth.uid());

-- Guardian reads location ONLY if the child has share_location = true.
create policy loc_guardian_read on public.child_locations
  for select using (public.is_sharing_guardian(user_id, 'location'));

-- Index for "latest location" lookups.
create index child_locations_latest_idx
  on public.child_locations (user_id, captured_at desc);

-- ----------------------------------------------------------------------------
-- xp_ledger — append-only record of every XP change. The profiles.xp value is
-- derived/maintained server-side from this. Clients read but never write.
-- ----------------------------------------------------------------------------
create table public.xp_ledger (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  delta       int not null,               -- +earn or -spend
  reason      text not null,              -- 'checkin','win','purchase:streak_freeze',...
  created_at  timestamptz not null default now()
);
alter table public.xp_ledger enable row level security;
create policy ledger_owner_read on public.xp_ledger
  for select using (user_id = auth.uid());
-- No client insert policy: only SECURITY DEFINER functions write here.
