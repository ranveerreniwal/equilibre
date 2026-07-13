-- ============================================================================
-- Équilibre — Community content reporting (Migration 0029)
-- ----------------------------------------------------------------------------
-- The only moderation lever the community feed had was a per-device,
-- trivially-resettable local strike counter (lib/moderation.ts) that never
-- reaches the server — reinstalling the app or clearing storage erases it.
-- That's fine as a soft, same-session nudge, but it's not a real reporting
-- mechanism, and auto-escalating it into a server-side ban would just move
-- the same unverifiable local signal onto the account instead of fixing it.
--
-- This adds a real one: a Report button on posts/replies that writes a
-- human-reviewable row, checked server-side against the real target and
-- deduped per reporter so the same person can't spam-report one post. No
-- automatic action is taken on a report — review is a manual step (direct
-- DB access), matching how community_banned is already set today (there's
-- no self-service ban flow anywhere in this schema).
-- ============================================================================

create table public.content_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'reply')),
  target_id   uuid not null,
  reason      text check (reason is null or char_length(reason) <= 500),
  created_at  timestamptz not null default now()
);
alter table public.content_reports enable row level security;

-- No select policy for anyone, reporters included — reports are reviewed by
-- staff via direct DB access, not surfaced back through the client. Only the
-- report_content() RPC below can write, via its own auth check.

create index content_reports_target_idx on public.content_reports (target_type, target_id);

create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_exists boolean;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_target_type not in ('post', 'reply') then raise exception 'Invalid report target.'; end if;

  if p_target_type = 'post' then
    select exists(select 1 from public.posts where id = p_target_id) into v_exists;
  else
    select exists(select 1 from public.replies where id = p_target_id) into v_exists;
  end if;
  if not v_exists then raise exception 'That post no longer exists.'; end if;

  if exists(
    select 1 from public.content_reports
    where reporter_id = v_user and target_type = p_target_type and target_id = p_target_id
  ) then
    raise exception 'You already reported this.';
  end if;

  insert into public.content_reports (reporter_id, target_type, target_id, reason)
  values (v_user, p_target_type, p_target_id, nullif(trim(p_reason), ''));
end;
$$;

revoke execute on function public.report_content(text, uuid, text) from public;
grant  execute on function public.report_content(text, uuid, text) to authenticated;
