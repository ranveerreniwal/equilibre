-- ============================================================================
-- Équilibre — XP Economy (Migration 0004)
-- ----------------------------------------------------------------------------
-- The spec demands a "mathematically sound" economy that "accurately deducts
-- points and blocks insufficient-fund purchases." That guarantee only holds if
-- XP changes happen atomically on the server. These SECURITY DEFINER functions
-- are the ONLY way XP moves. The client calls them via RPC; it can never write
-- xp directly (blocked by the trigger in migration 0002).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- award_xp(delta, reason): add XP for an action (check-in, win, etc.)
-- Positive deltas only — earning. Records to the ledger and updates the cached
-- total on profiles in one transaction.
-- ----------------------------------------------------------------------------
create or replace function public.award_xp(p_delta int, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_new  int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_delta <= 0 then raise exception 'award_xp expects a positive delta.'; end if;

  insert into public.xp_ledger (user_id, delta, reason)
    values (v_user, p_delta, p_reason);

  update public.profiles
    set xp = xp + p_delta
    where id = v_user
    returning xp into v_new;

  return v_new;
end;
$$;

-- ----------------------------------------------------------------------------
-- spend_xp(cost, reason): the overdraft-protected purchase gate.
-- Locks the row, checks balance, and RAISES if insufficient — so the caller
-- gets a clean "Insufficient XP" error and NOTHING is deducted.
-- Returns the new balance on success.
-- ----------------------------------------------------------------------------
create or replace function public.spend_xp(p_cost int, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_bal  int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_cost <= 0 then raise exception 'spend_xp expects a positive cost.'; end if;

  -- Lock this user's profile row for the duration of the transaction.
  select xp into v_bal from public.profiles where id = v_user for update;

  if v_bal < p_cost then
    -- Custom SQLSTATE so the client can distinguish this from other errors.
    raise exception 'INSUFFICIENT_XP: balance % < cost %', v_bal, p_cost
      using errcode = 'P0001';
  end if;

  insert into public.xp_ledger (user_id, delta, reason)
    values (v_user, -p_cost, p_reason);

  update public.profiles set xp = xp - p_cost where id = v_user
    returning xp into v_bal;

  return v_bal;
end;
$$;

-- ----------------------------------------------------------------------------
-- Inventory: things bought with XP (streak-freeze tokens, pet accessories).
-- ----------------------------------------------------------------------------
create table public.inventory (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  item_key    text not null,              -- 'streak_freeze','pet_hat','pet_crown',...
  qty         int not null default 1 check (qty >= 0),
  created_at  timestamptz not null default now(),
  unique (user_id, item_key)
);
alter table public.inventory enable row level security;
create policy inventory_owner_read on public.inventory
  for select using (user_id = auth.uid());
-- Writes go only through purchase_item().

-- ----------------------------------------------------------------------------
-- purchase_item(item_key, cost): spend + grant, atomically.
-- If spend_xp raises INSUFFICIENT_XP, the whole thing rolls back and the item
-- is never granted. This is the single source of truth for the store.
-- ----------------------------------------------------------------------------
create or replace function public.purchase_item(p_item_key text, p_cost int)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_bal  int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  -- spend_xp will raise INSUFFICIENT_XP and abort the transaction if too poor.
  v_bal := public.spend_xp(p_cost, 'purchase:' || p_item_key);

  insert into public.inventory (user_id, item_key, qty)
    values (v_user, p_item_key, 1)
    on conflict (user_id, item_key)
    do update set qty = public.inventory.qty + 1;

  return v_bal;   -- new balance after purchase
end;
$$;

-- ----------------------------------------------------------------------------
-- consume_streak_freeze(): called by the daily streak check when a day was
-- missed. If the user owns a token, consume one and preserve the streak.
-- Returns true if a freeze was consumed.
-- ----------------------------------------------------------------------------
create or replace function public.consume_streak_freeze()
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_qty  int;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select qty into v_qty from public.inventory
    where user_id = v_user and item_key = 'streak_freeze' for update;

  if coalesce(v_qty,0) < 1 then
    return false;
  end if;

  update public.inventory set qty = qty - 1
    where user_id = v_user and item_key = 'streak_freeze';

  return true;
end;
$$;
