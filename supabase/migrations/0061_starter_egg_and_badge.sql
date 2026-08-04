-- ============================================================================
-- Équilibre migration 0061: first-session retention pass (beta feedback:
-- "good but doesn't hook anyone" / "nothing stood out").
-- ----------------------------------------------------------------------------
-- grant_starter_egg(): a brand-new user's first visit to the Pets tab was a
-- completely empty room — zero pets, zero eggs, and the cheapest egg (Common,
-- 50 Petals) needed a couple of real actions worth of Petals before it was
-- even affordable. The hatch-reveal sequence, rarity escalation, and Neon
-- combining are the single most distinctive, polished thing in this app —
-- and were invisible to a new user until they ground toward an egg on their
-- own. Called once from app/onboarding.tsx's finish(), mirroring buy_egg()'s
-- shape exactly (migration 0057) but skipping the Petals cost.
-- ============================================================================

create or replace function public.grant_starter_egg()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user    uuid := auth.uid();
  v_id      uuid;
  v_already boolean;
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;

  -- Idempotent: anyone who already has an egg or a pet — whether from a
  -- prior call here, a Petals purchase, or a trade — has already gotten (or
  -- earned) their first one. Never grants a second free egg on replay.
  select exists(select 1 from public.user_eggs where user_id = v_user)
      or exists(select 1 from public.user_pets where user_id = v_user)
    into v_already;
  if v_already then
    raise exception 'Starter egg already granted.';
  end if;

  insert into public.user_eggs (user_id, rarity_tier, source)
  values (v_user, 'common', 'starter_grant')
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.grant_starter_egg() from public;
grant  execute on function public.grant_starter_egg() to authenticated;
