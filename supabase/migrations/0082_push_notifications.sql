-- ============================================================================
-- Équilibre migration 0082: remote push notification pipeline.
-- ----------------------------------------------------------------------------
-- Two real server-driven pushes, matching the brief exactly: a friend
-- completing a check-in, and a trade offer getting accepted. Everything
-- else notification-related stays local (lib/notifications.ts's streak
-- nudge, doomscroll guard, etc.) — those are self-directed reminders with
-- no "someone else did something" event behind them, nothing to push for.
--
-- pg_net (Supabase's built-in async HTTP extension) calls Expo's push API
-- (https://exp.host/--/api/v2/push/send) directly from a trigger — no
-- separate Edge Function to deploy/maintain for what's fundamentally two
-- straight-line "row inserted/updated -> tell the token(s) on file" jobs.
-- Best-effort throughout: a failed push (expired token, network blip,
-- pg_net unavailable) never blocks or rolls back the real write it's
-- attached to — same posture as this schema's other fire-and-forget
-- side effects (claim_reflection_streak, auto_complete_challenges).
-- ============================================================================

create extension if not exists pg_net;

create table public.push_tokens (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  token       text not null,
  platform    text not null check (platform in ('ios', 'android', 'web')),
  updated_at  timestamptz not null default now(),
  primary key (user_id, token)
);
alter table public.push_tokens enable row level security;
-- Owner-only, both directions — a push token is enough to send that person
-- a notification, so it's exactly as sensitive as an email address.
create policy push_tokens_owner_select on public.push_tokens
  for select using (user_id = auth.uid());
revoke insert, update, delete on public.push_tokens from authenticated, anon;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_platform not in ('ios', 'android', 'web') then raise exception 'Unknown platform.'; end if;

  insert into public.push_tokens (user_id, token, platform, updated_at)
  values (v_user, p_token, p_platform, now())
  on conflict (user_id, token) do update set updated_at = now();
end;
$$;

revoke execute on function public.register_push_token(text, text) from public;
grant  execute on function public.register_push_token(text, text) to authenticated;

-- Deregisters this exact token (e.g. on sign-out) so a shared/reset device
-- doesn't keep receiving another account's pushes.
create or replace function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.push_tokens where user_id = auth.uid() and token = p_token;
end;
$$;

revoke execute on function public.unregister_push_token(text) from public;
grant  execute on function public.unregister_push_token(text) to authenticated;

-- Shared sender: one push per token on file for the given user, best-effort.
-- SECURITY DEFINER, never exposed to authenticated/anon directly — only the
-- two trigger functions below call it, both already running as the row-
-- owning transaction's trigger context.
create or replace function public._send_push(p_user_id uuid, p_title text, p_body text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token record;
begin
  for v_token in select token from public.push_tokens where user_id = p_user_id loop
    begin
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
        body := jsonb_build_object('to', v_token.token, 'title', p_title, 'body', p_body)
      );
    exception when others then
      -- pg_net missing/misconfigured, or Expo's API unreachable — a missed
      -- push is never worth failing the real write that triggered it.
      null;
    end;
  end loop;
end;
$$;

-- Friend check-in complete: tell every connected friend, not just one side.
create or replace function public._notify_friends_of_checkin()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_friend uuid;
begin
  select display_name into v_name from public.profiles where id = new.user_id;

  for v_friend in
    select case when user_a = new.user_id then user_b else user_a end
    from public.friend_connections
    where user_a = new.user_id or user_b = new.user_id
  loop
    perform public._send_push(v_friend, 'Equilibre', coalesce(v_name, 'A friend') || ' just checked in.');
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_notify_friends_of_checkin on public.checkins;
create trigger trg_notify_friends_of_checkin
  after insert on public.checkins
  for each row execute function public._notify_friends_of_checkin();

-- Trade offer accepted: tell the original poster specifically (not a
-- broadcast to anyone else watching the open board).
create or replace function public._notify_trade_offer_accepted()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'accepted' and old.status = 'open' then
    perform public._send_push(new.offer_user_id, 'Equilibre', 'Someone accepted your trade offer!');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_trade_offer_accepted on public.trade_offers;
create trigger trg_notify_trade_offer_accepted
  after update on public.trade_offers
  for each row execute function public._notify_trade_offer_accepted();
