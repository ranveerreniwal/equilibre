-- ============================================================================
-- Équilibre migration 0069: Feed — a direct, tappable pet interaction.
-- ----------------------------------------------------------------------------
-- Pets currently grow entirely passively: any XP earned anywhere in the app
-- feeds the active pet's care_points automatically (award_xp(), 0057) — real
-- and honest, but there's nothing to actually DO with a pet once you have
-- one beyond "Do a trick" (pure animation, no growth effect) and Rename.
-- Adopt Me's actual analogue is buying food and feeding it to a pet directly.
--
-- Deliberately a Petals SINK, not a new XP/care source with its own reward
-- logic — this session's adversarial audit (0066/0068) found and closed
-- several "award something for a bare RPC call, no real cost or proof"
-- gaps. Feed avoids that shape entirely: it spends a real, already-earned
-- resource (via spend_petals(), the same overdraft-protected function every
-- other purchase in this schema uses) for a small, fixed, capped-by-your-
-- own-balance care_points boost. There's no exploit here to close because
-- there's no free reward — a user who "abuses" this just spent their own
-- Petals faster than intended, the same as any other purchase.
-- ============================================================================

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

  -- Ownership checked before spending anything — an uncaught exception
  -- would roll back the whole transaction (including spend_petals' own
  -- ledger insert) anyway, but failing fast here avoids the pointless
  -- spend attempt entirely for an invalid pet_id.
  if not exists (select 1 from public.user_pets where id = p_pet_id and user_id = v_user) then
    raise exception 'Pet not found.';
  end if;

  perform public.spend_petals(v_cost, 'feed_pet');

  update public.user_pets
    set care_points = care_points + v_care,
        growth_stage = least(4, (care_points + v_care) / 50)
    where id = p_pet_id and user_id = v_user
    returning * into v_pet;

  return v_pet;
end;
$$;

revoke execute on function public.feed_pet(uuid) from public;
grant  execute on function public.feed_pet(uuid) to authenticated;
