-- ============================================================================
-- Equilibre migration 0058: Neon / Mega-Neon pet combining.
-- ----------------------------------------------------------------------------
-- Adopt Me's signature prestige mechanic: combine 4 Full Grown pets of the
-- same species (and same neon tier) into one glowing Neon pet; 4 Neons into
-- one Mega-Neon. No new species art needed — the glow is a client-side
-- animated overlay (lib/petSystem/NeonGlow.tsx) behind the existing SVG.
-- ----------------------------------------------------------------------------
-- Race-condition posture matches 0057's accept_trade_offer: lock the
-- candidate rows first (FOR UPDATE inside the selecting subquery), re-verify
-- there are still really 4 eligible after the lock, then delete+insert in
-- the same transaction — a concurrent second combine attempt on the same
-- pets simply finds fewer than 4 left and fails cleanly.
-- ============================================================================

alter table public.user_pets
  add column if not exists neon_level int not null default 0 check (neon_level between 0 and 2);

create or replace function public.combine_neon(p_species_key text, p_neon_level int)
returns public.user_pets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user     uuid := auth.uid();
  v_ids      uuid[];
  v_nickname text;
  v_rarity   text;
  v_new      public.user_pets;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  if p_neon_level not in (0, 1) then raise exception 'Cannot combine beyond Mega-Neon.'; end if;

  select array_agg(id), min(nickname), min(rarity) into v_ids, v_nickname, v_rarity
  from (
    select id, nickname, rarity
    from public.user_pets
    where user_id = v_user and species_key = p_species_key and neon_level = p_neon_level and growth_stage = 4
    order by acquired_at asc
    limit 4
    for update
  ) sub;

  if v_ids is null or array_length(v_ids, 1) < 4 then
    raise exception 'You need 4 Full Grown pets of that species and tier to combine.';
  end if;

  delete from public.user_pets where id = any(v_ids);

  insert into public.user_pets (user_id, species_key, rarity, nickname, growth_stage, care_points, neon_level)
  values (v_user, p_species_key, v_rarity, v_nickname, 4, 200, p_neon_level + 1)
  returning * into v_new;

  return v_new;
end;
$$;

revoke execute on function public.combine_neon(text, int) from public;
grant  execute on function public.combine_neon(text, int) to authenticated;
