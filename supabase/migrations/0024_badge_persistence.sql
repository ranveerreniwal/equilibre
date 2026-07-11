-- ============================================================================
-- Équilibre — Server-Side Badge Persistence (Migration 0024)
-- ----------------------------------------------------------------------------
-- The 22 core badges' "earned" state was recomputed client-side on every
-- load from a BadgeStats snapshot (lib/badgeStats.ts) — no badges table
-- existed anywhere, so nothing was ever durably recorded. About half of the
-- 22 conditions source from local AsyncStorage trackers (mood count, focus
-- sessions, wheel spins, grass missions, tobacco/alcohol days, photo-verified
-- goals) that this app deliberately keeps local (no backend for them exists
-- and isn't being added here — see CLAUDE.md's local-first fallback pattern).
--
-- This migration does NOT make every underlying stat server-verified — that
-- would mean building server tables for wheel spins, grass missions, etc.,
-- a much larger change than "badges are fake." What it fixes specifically:
-- once a badge's live condition is true, that moment is now durably recorded
-- server-side, so clearing/editing local storage afterward can no longer
-- un-earn a badge or erase prestige. Recording is idempotent (upsert-once),
-- append-only from the client's point of view, and the client can only ever
-- write its OWN earned rows for itself.
-- ============================================================================

create table public.user_badges (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  badge_key  text not null,
  earned_at  timestamptz not null default now(),
  unique (user_id, badge_key)
);
alter table public.user_badges enable row level security;

create policy user_badges_owner_select on public.user_badges
  for select using (user_id = auth.uid());
-- No insert/update/delete policy — the only write path is the RPC below.

create or replace function public.record_badge_earned(p_badge_key text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not authenticated.';
  end if;
  insert into public.user_badges (user_id, badge_key)
  values (v_user, p_badge_key)
  on conflict (user_id, badge_key) do nothing;
end;
$$;
grant execute on function public.record_badge_earned(text) to authenticated;

create or replace function public.my_earned_badges()
returns table (badge_key text)
language sql
stable
security definer
set search_path = public
as $$
  select ub.badge_key from public.user_badges ub where ub.user_id = auth.uid();
$$;
grant execute on function public.my_earned_badges() to authenticated;
