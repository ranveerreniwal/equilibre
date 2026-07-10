-- ============================================================================
-- Équilibre — Petals Economy + Daily XP Cap (Migration 0008)
-- ----------------------------------------------------------------------------
-- ORIGINAL.html's economy has TWO currencies: XP (drives level, never spent)
-- and Petals (earned 1:1 alongside XP, spent in the rewards shop — buying
-- things never lowers your level). Migration 0004 only modeled XP and spent
-- it directly for purchases, which meant "buying things never lowers your
-- level" was false. This migration adds real Petals, and folds in
-- ORIGINAL.html's 400 XP/day earn cap (anti-farming) into award_xp() since
-- both changes touch the same function.
-- ============================================================================

alter table public.profiles
  add column if not exists petals int not null default 0 check (petals >= 0);

-- Keep petals out of the client-writable set alongside xp/streak/community_banned.
create or replace function public.protect_server_columns()
returns trigger language plpgsql as $$
begin
  if new.xp is distinct from old.xp
     or new.petals is distinct from old.petals
     or new.streak is distinct from old.streak
     or new.community_banned is distinct from old.community_banned
     or new.account_type is distinct from old.account_type then
    raise exception 'Protected columns (xp, petals, streak, community_banned, account_type) cannot be modified by clients.';
  end if;
  return new;
end;
$$;

create table public.petals_ledger (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  delta       int not null,
  reason      text not null,
  created_at  timestamptz not null default now()
);
alter table public.petals_ledger enable row level security;
create policy petals_ledger_owner_read on public.petals_ledger
  for select using (user_id = auth.uid());
-- No client insert policy: only SECURITY DEFINER functions write here.

-- ----------------------------------------------------------------------------
-- award_xp: now enforces ORIGINAL.html's 400 XP/day earn cap, and awards
-- Petals 1:1 alongside whatever XP actually lands (post-cap), matching
-- ORIGINAL.html's earnPetals(actual) being called from addXp(). If the cap is
-- already hit, XP/Petals both credit zero but the function still succeeds
-- (the caller's action — a check-in, a win, etc. — should still save; it just
-- doesn't pay out more today).
-- ----------------------------------------------------------------------------
create or replace function public.award_xp(p_delta int, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_new  int;
  v_earned_today int;
  v_room int;
  v_actual int;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_delta <= 0 then raise exception 'award_xp expects a positive delta.'; end if;

  select coalesce(sum(delta), 0) into v_earned_today
    from public.xp_ledger
    where user_id = v_user and delta > 0 and created_at >= v_day_start;

  v_room := greatest(0, 400 - v_earned_today);
  v_actual := least(p_delta, v_room);

  select xp into v_new from public.profiles where id = v_user;

  if v_actual > 0 then
    insert into public.xp_ledger (user_id, delta, reason) values (v_user, v_actual, p_reason);
    insert into public.petals_ledger (user_id, delta, reason) values (v_user, v_actual, p_reason);

    update public.profiles
      set xp = xp + v_actual, petals = petals + v_actual
      where id = v_user
      returning xp into v_new;
  end if;

  return v_new;
end;
$$;

-- ----------------------------------------------------------------------------
-- spend_petals(cost, reason): overdraft-protected, mirrors spend_xp exactly
-- but against the petals balance — so purchases never touch xp/level.
-- ----------------------------------------------------------------------------
create or replace function public.spend_petals(p_cost int, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_bal  int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_cost <= 0 then raise exception 'spend_petals expects a positive cost.'; end if;

  select petals into v_bal from public.profiles where id = v_user for update;

  if v_bal < p_cost then
    raise exception 'INSUFFICIENT_PETALS: balance % < cost %', v_bal, p_cost
      using errcode = 'P0001';
  end if;

  insert into public.petals_ledger (user_id, delta, reason) values (v_user, -p_cost, p_reason);

  update public.profiles set petals = petals - p_cost where id = v_user
    returning petals into v_bal;

  return v_bal;
end;
$$;

-- ----------------------------------------------------------------------------
-- purchase_item_petals: spend + grant, atomically, against Petals. Replaces
-- purchase_item (XP-spending) as the path new purchases should use; the old
-- XP-spending purchase_item is left in place for now since nothing else
-- references removing it, but new client code should call this one.
-- ----------------------------------------------------------------------------
create or replace function public.purchase_item_petals(p_item_key text, p_cost int)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_bal  int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  v_bal := public.spend_petals(p_cost, 'purchase:' || p_item_key);

  insert into public.inventory (user_id, item_key, qty)
    values (v_user, p_item_key, 1)
    on conflict (user_id, item_key)
    do update set qty = public.inventory.qty + 1;

  return v_bal;
end;
$$;
