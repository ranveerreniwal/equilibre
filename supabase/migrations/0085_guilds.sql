-- ============================================================================
-- Équilibre migration 0085: cooperative Guilds with XP/Petals pooling.
-- ----------------------------------------------------------------------------
-- Same "anti-Duolingo-league shape" this schema already committed to for
-- friend connections (0067): no guild leaderboard, no ranking guilds against
-- each other, no per-member ranking inside a guild either. A guild's pooled
-- XP/Petals is a single cooperative number everyone in it contributed to —
-- shown as one shared total, not a scoreboard.
--
-- Pooling is computed, not stored: a guild's pooled_xp/pooled_petals is the
-- live sum of its CURRENT members' xp_ledger/petals_ledger earnings since
-- each member's own joined_at. This deliberately avoids adding a second
-- write path next to every existing XP/Petals-awarding RPC (award_xp,
-- award_xp_for_reason, sync_health_activity, ...) — a duplicate-insert
-- "also credit the guild pool" step at each of those call sites would be
-- exactly the kind of parallel, easy-to-miss economy path this session's
-- adversarial audit (Batch 2 #11) has been closing, not opening a new one.
-- A member who leaves stops counting toward the pool immediately (their
-- past earnings while they were a member don't retroactively vanish from
-- history, they just stop being summed once they're no longer in
-- guild_members); a member who joins only counts from their own joined_at
-- forward, same "no retroactive credit" reasoning 0067's weekly counts use.
--
-- One guild per user (enforced via unique(user_id) on guild_members) keeps
-- the mental model simple — no membership-across-multiple-guilds edge cases
-- to reason about anywhere in this migration.
-- ============================================================================

create table public.guilds (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  emoji       text not null default '🌱',
  created_by  uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  constraint guilds_name_length check (char_length(trim(name)) between 2 and 24)
);
alter table public.guilds enable row level security;
-- Browsable by any authenticated user (same openness as the trade board,
-- 0080) so there's something to join — writes only ever go through the
-- RPCs below.
create policy guilds_read on public.guilds for select using (auth.role() = 'authenticated');

create table public.guild_members (
  guild_id   uuid not null references public.guilds(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (guild_id, user_id),
  unique (user_id)
);
alter table public.guild_members enable row level security;
create policy guild_members_read on public.guild_members for select using (auth.role() = 'authenticated');

create index guild_members_guild_idx on public.guild_members(guild_id);

-- Same profanity/self-harm/harassment pattern list as 0050's post/reply
-- moderation, ported to a `name` column instead of `body` — a guild name is
-- just as visible to strangers as a post, so it gets the same backstop
-- against a forged direct-API insert bypassing the client's own check.
create or replace function public.moderate_guild_name()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_patterns text[] := array[
    '\ykill(ing)?\s+myself\y', '\yend(ing)?\s+(it|my life)\y', '\ysuicid',
    '\ywant\s+to\s+die\y', '\yself[-\s]?harm', '\yhurt(ing)?\s+myself\y',
    '\ykill\s+yourself\y', '\ykys\y', '\yi\s+hate\s+you\y',
    '\ynudes?\y', '\ysend\s+pics?\y', '\ynaked\y', '\yporn',
    '\yf+u+c+k+', '\ys+h+i+t+', '\yb+i+t+c+h+', '\ya+s+s+h+o+l+e+'
  ];
  v_pat text;
begin
  foreach v_pat in array v_patterns loop
    if new.name ~* v_pat then
      raise exception 'That guild name isn''t allowed.';
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists moderate_guilds_name on public.guilds;
create trigger moderate_guilds_name before insert on public.guilds
  for each row execute function public.moderate_guild_name();

-- ----------------------------------------------------------------------------
-- create_guild(name, emoji) — caller must not already be in a guild.
-- ----------------------------------------------------------------------------
create or replace function public.create_guild(p_name text, p_emoji text default '🌱')
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_guild_id uuid;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  if exists (select 1 from public.guild_members where user_id = v_user) then
    raise exception 'Leave your current guild before creating a new one.';
  end if;

  insert into public.guilds (name, emoji, created_by)
    values (trim(p_name), coalesce(nullif(trim(p_emoji), ''), '🌱'), v_user)
    returning id into v_guild_id;

  insert into public.guild_members (guild_id, user_id) values (v_guild_id, v_user);

  return v_guild_id;
end;
$$;

revoke execute on function public.create_guild(text, text) from public;
grant  execute on function public.create_guild(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- join_guild(guild_id) — capped at 8 members; advisory-locked on the guild id
-- so two concurrent joins can't both squeeze past the cap (same race-safety
-- pattern as accept_trade_offer's profile locks, 0080/0083).
-- ----------------------------------------------------------------------------
create or replace function public.join_guild(p_guild_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_count int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  if exists (select 1 from public.guild_members where user_id = v_user) then
    raise exception 'Leave your current guild before joining another.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_guild_id::text || ':guild_join', 0));

  if not exists (select 1 from public.guilds where id = p_guild_id) then
    raise exception 'That guild no longer exists.';
  end if;

  select count(*) into v_count from public.guild_members where guild_id = p_guild_id;
  if v_count >= 8 then
    raise exception 'That guild is full.';
  end if;

  insert into public.guild_members (guild_id, user_id) values (p_guild_id, v_user);
end;
$$;

revoke execute on function public.join_guild(uuid) from public;
grant  execute on function public.join_guild(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- leave_guild() — deletes an emptied guild (nothing pooling anymore, no
-- reason to keep cluttering the browse list). No ownership-transfer concept
-- to fix here — this MVP has no owner-only action a remaining member would
-- be blocked from once the creator leaves.
-- ----------------------------------------------------------------------------
create or replace function public.leave_guild()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_guild_id uuid;
  v_remaining int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  delete from public.guild_members where user_id = v_user returning guild_id into v_guild_id;
  if v_guild_id is null then
    raise exception 'You are not in a guild.';
  end if;

  select count(*) into v_remaining from public.guild_members where guild_id = v_guild_id;
  if v_remaining = 0 then
    delete from public.guilds where id = v_guild_id;
  end if;
end;
$$;

revoke execute on function public.leave_guild() from public;
grant  execute on function public.leave_guild() to authenticated;

-- ----------------------------------------------------------------------------
-- list_guilds() — browse: every guild, member count, live pooled totals, and
-- whether the caller is already in it. No ranking/ordering by pool size —
-- newest-first, same non-competitive framing as everywhere else.
-- ----------------------------------------------------------------------------
create or replace function public.list_guilds()
returns table(
  id uuid, name text, emoji text, member_count int,
  pooled_xp bigint, pooled_petals bigint, is_mine boolean, created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    g.id, g.name, g.emoji,
    (select count(*)::int from public.guild_members gm where gm.guild_id = g.id),
    coalesce((
      select sum(greatest(xl.delta, 0))::bigint
      from public.guild_members gm
      join public.xp_ledger xl on xl.user_id = gm.user_id and xl.created_at >= gm.joined_at
      where gm.guild_id = g.id
    ), 0),
    coalesce((
      select sum(greatest(pl.delta, 0))::bigint
      from public.guild_members gm
      join public.petals_ledger pl on pl.user_id = gm.user_id and pl.created_at >= gm.joined_at
      where gm.guild_id = g.id
    ), 0),
    exists (select 1 from public.guild_members gm where gm.guild_id = g.id and gm.user_id = auth.uid()),
    g.created_at
  from public.guilds g
  order by g.created_at desc;
$$;

revoke execute on function public.list_guilds() from public;
grant  execute on function public.list_guilds() to authenticated;

-- ----------------------------------------------------------------------------
-- guild_roster(guild_id) — per-member contribution, visible only to fellow
-- members (same "must already be connected" gate as 0067's weekly_checkin_
-- counts). Shown inside your own guild as a cooperative "who's chipped in"
-- view, not a public ranking.
-- ----------------------------------------------------------------------------
create or replace function public.guild_roster(p_guild_id uuid)
returns table(
  user_id uuid, display_name text, joined_at timestamptz,
  contributed_xp bigint, contributed_petals bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.guild_members where guild_id = p_guild_id and user_id = auth.uid()
  ) then
    raise exception 'You are not a member of that guild.';
  end if;

  return query
    select
      gm.user_id, p.display_name, gm.joined_at,
      coalesce((select sum(greatest(xl.delta, 0))::bigint from public.xp_ledger xl
                where xl.user_id = gm.user_id and xl.created_at >= gm.joined_at), 0),
      coalesce((select sum(greatest(pl.delta, 0))::bigint from public.petals_ledger pl
                where pl.user_id = gm.user_id and pl.created_at >= gm.joined_at), 0)
    from public.guild_members gm
    join public.profiles p on p.id = gm.user_id
    where gm.guild_id = p_guild_id
    order by gm.joined_at asc;
end;
$$;

revoke execute on function public.guild_roster(uuid) from public;
grant  execute on function public.guild_roster(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- check_guild_milestones() — opportunistic, best-effort, called by the client
-- after actions that could plausibly move the pool (same posture as
-- registerPushToken/syncHealthActivity: cheap to call redundantly, safe to
-- skip). Recomputes the caller's guild's pooled_xp SERVER-SIDE (never trusts
-- a client-supplied number or badge_key — the exact gap 0073 closed for the
-- original per-user badge conditions) and awards a badge to every CURRENT
-- member who has personally contributed at least 1 XP since joining, once
-- the guild's pool crosses a threshold. That contribution floor matters:
-- without it, someone could join a big active guild seconds after it
-- crosses 20000 and walk away with the gold badge for zero effort of their
-- own — exactly the shape of exploit Batch 2's audit closed everywhere
-- else in this schema. Idempotent via user_badges' existing unique(user_id,
-- badge_key) — safe to call as often as the client likes.
-- ----------------------------------------------------------------------------
create or replace function public.check_guild_milestones()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guild_id uuid;
  v_pooled_xp bigint;
  v_badge_key text;
begin
  select guild_id into v_guild_id from public.guild_members where user_id = auth.uid();
  if v_guild_id is null then return; end if;

  select coalesce(sum(greatest(xl.delta, 0)), 0) into v_pooled_xp
    from public.guild_members gm
    join public.xp_ledger xl on xl.user_id = gm.user_id and xl.created_at >= gm.joined_at
    where gm.guild_id = v_guild_id;

  v_badge_key := case
    when v_pooled_xp >= 20000 then 'guild_gold_20000'
    when v_pooled_xp >= 5000  then 'guild_silver_5000'
    when v_pooled_xp >= 1000  then 'guild_bronze_1000'
    else null
  end;
  if v_badge_key is null then return; end if;

  insert into public.user_badges (user_id, badge_key)
    select gm.user_id, v_badge_key
    from public.guild_members gm
    where gm.guild_id = v_guild_id
      and exists (
        select 1 from public.xp_ledger xl
        where xl.user_id = gm.user_id and xl.created_at >= gm.joined_at and xl.delta > 0
      )
    on conflict (user_id, badge_key) do nothing;
end;
$$;

revoke execute on function public.check_guild_milestones() from public;
grant  execute on function public.check_guild_milestones() to authenticated;
