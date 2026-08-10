-- ============================================================================
-- Équilibre migration 0076: one shared pet-growth formula.
-- ----------------------------------------------------------------------------
-- award_xp() (0057) and feed_pet() (0069/0075) each inlined the exact same
-- "50 care_points per growth stage, capped at 4" formula separately. Tuning
-- that curve later meant remembering to update both in lockstep — missing
-- one would silently desync XP-driven growth from Feed-driven growth.
-- Factored into one small helper both functions call instead.
--
-- lib/petSystem/rarity.ts's CARE_POINTS_PER_STAGE client constant is left
-- as-is — it's display-only (a progress bar toward the next stage), never
-- authoritative, so there's no server call it could make instead; it just
-- needs to be kept in sync by hand if this formula ever changes, same as
-- any other client-side display constant mirroring a server rule.
-- ============================================================================

create or replace function public.pet_growth_stage(p_care_points int)
returns int
language sql
immutable
as $$
  select least(4, p_care_points / 50);
$$;

create or replace function public.award_xp(p_delta int, p_reason text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_new  int;
  v_earned_today int;
  v_room int;
  v_actual int;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
  v_active_pet uuid;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_delta <= 0 then raise exception 'award_xp expects a positive delta.'; end if;

  select xp, active_pet_id into v_new, v_active_pet from public.profiles where id = v_user for update;

  select coalesce(sum(delta), 0) into v_earned_today
    from public.xp_ledger
    where user_id = v_user and delta > 0 and created_at >= v_day_start;

  v_room := greatest(0, 400 - v_earned_today);
  v_actual := least(p_delta, v_room);

  if v_actual > 0 then
    insert into public.xp_ledger (user_id, delta, reason) values (v_user, v_actual, p_reason);
    insert into public.petals_ledger (user_id, delta, reason) values (v_user, v_actual, p_reason);

    update public.profiles
      set xp = xp + v_actual, petals = petals + v_actual
      where id = v_user
      returning xp into v_new;

    if v_active_pet is not null then
      update public.user_pets
        set care_points = care_points + v_actual,
            growth_stage = public.pet_growth_stage(care_points + v_actual)
        where id = v_active_pet and user_id = v_user;
    end if;
  end if;

  return v_new;
end;
$$;

create or replace function public.feed_pet(p_pet_id uuid)
returns public.user_pets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_cost constant int := 15;
  v_care constant int := 15;
  v_pet  public.user_pets;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  if not exists (
    select 1 from public.user_pets where id = p_pet_id and user_id = v_user for update
  ) then
    raise exception 'Pet not found.';
  end if;

  perform public.spend_petals(v_cost, 'feed_pet');

  update public.user_pets
    set care_points = care_points + v_care,
        growth_stage = public.pet_growth_stage(care_points + v_care)
    where id = p_pet_id and user_id = v_user
    returning * into v_pet;

  if v_pet is null then
    raise exception 'Pet no longer available.';
  end if;

  return v_pet;
end;
$$;
