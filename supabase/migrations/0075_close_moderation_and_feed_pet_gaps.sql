-- ============================================================================
-- Équilibre migration 0075: close three gaps.
-- ----------------------------------------------------------------------------
-- 0. complete_challenge() (0049) required p_reflection to be non-null/
--    non-empty, but never checked its shape — a raw RPC call could still
--    pass {skipped: true, answers: []} (the exact payload the client's
--    "Skip these questions" button used to send) and be awarded full XP
--    with zero verification. The client no longer has a skip path
--    (lib/useTaskVerification.tsx), but the RPC itself needs to reject it
--    too — a client-only fix doesn't stop a direct API call.
--
-- 1. is_banned() (0006) only ever checked profiles.community_banned — a
--    PERMANENT ban. It never looked at user_moderation_strikes.blocked_until
--    (0059), the TEMPORARY timeout record_moderation_strike() sets after
--    repeated violations. The client (lib/moderation.ts) disables the
--    compose UI during a timeout, but posts_write/replies_write's RLS check
--    is the only thing that actually stops a raw insert — so a user could
--    post/reply freely for the entire timeout window via any direct call
--    bypassing the app UI. Folding the temporary-timeout check into
--    is_banned() closes that at the one place both policies already gate on.
--
-- 2. feed_pet() (0069) checked pet ownership with a plain SELECT (no row
--    lock), then spent Petals, then updated the pet in a separate statement.
--    A concurrent trade/combine on the same pet between those steps leaves
--    the UPDATE matching zero rows — the user is charged Petals with no
--    care-points benefit, and the function returns NULL to a client that
--    reads `.nickname` off it unconditionally. Locking the row up front
--    (same FOR UPDATE pattern complete_challenge already uses) and raising
--    if the final UPDATE affects no row closes both the race and the silent
--    NULL return.
-- ============================================================================

create or replace function public.complete_challenge(p_challenge_id uuid, p_reflection jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_kind text;
  v_completed_at timestamptz;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  select user_id, kind, completed_at into v_owner, v_kind, v_completed_at
  from public.challenges where id = p_challenge_id for update;

  if v_owner is null or v_owner <> v_user then raise exception 'Challenge not found.'; end if;
  if v_kind <> 'manual' then raise exception 'This challenge auto-completes — nothing to confirm here.'; end if;
  if v_completed_at is not null then raise exception 'Already completed.'; end if;
  if p_reflection is null or p_reflection = '{}'::jsonb then raise exception 'A reflection answer is required.'; end if;
  if (p_reflection->>'skipped') = 'true' then raise exception 'A reflection answer is required.'; end if;
  if coalesce(jsonb_array_length(p_reflection->'answers'), 0) = 0 then raise exception 'A reflection answer is required.'; end if;

  return public._complete_challenge_core(p_challenge_id, p_reflection);
end;
$$;

create or replace function public.is_banned()
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_permanently_banned boolean;
  v_blocked_until timestamptz;
begin
  select community_banned into v_permanently_banned from public.profiles where id = v_user;
  if v_permanently_banned is null then
    return true; -- fail closed: no profile means unable to post
  end if;
  if v_permanently_banned then
    return true;
  end if;

  select blocked_until into v_blocked_until
  from public.user_moderation_strikes where user_id = v_user;

  return v_blocked_until is not null and v_blocked_until > now();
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

  -- FOR UPDATE locks the row for the rest of this transaction, so a
  -- concurrent trade/combine on the same pet blocks until this commits (or
  -- this blocks until that commits and then correctly sees the new owner,
  -- or no owner) instead of both racing past their own ownership checks.
  if not exists (
    select 1 from public.user_pets where id = p_pet_id and user_id = v_user for update
  ) then
    raise exception 'Pet not found.';
  end if;

  perform public.spend_petals(v_cost, 'feed_pet');

  update public.user_pets
    set care_points = care_points + v_care,
        growth_stage = least(4, (care_points + v_care) / 50)
    where id = p_pet_id and user_id = v_user
    returning * into v_pet;

  if v_pet is null then
    raise exception 'Pet no longer available.';
  end if;

  return v_pet;
end;
$$;
