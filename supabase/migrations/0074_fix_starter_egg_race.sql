-- ============================================================================
-- Équilibre migration 0074: close a double-grant race in grant_starter_egg().
-- ----------------------------------------------------------------------------
-- grant_starter_egg() (migration 0061) checks "does this user already have
-- any egg or pet" and only inserts if not — but that check is a plain
-- SELECT with no lock, so two concurrent calls (app/onboarding.tsx's
-- finish() firing twice — a double-tap on a slow connection, or a scripted
-- client calling supabase.rpc('grant_starter_egg') twice in a Promise.all)
-- can both see zero eggs/pets, both pass the guard, and both insert —
-- one brand-new account ends up with 2 free starter eggs instead of 1.
-- Low value (one extra Common egg, 50 Petals worth), but it's the exact
-- "call the same RPC twice concurrently before the already-claimed flag is
-- written" shape this audit pass was asked to check for, and the fix is a
-- one-line addition, same pg_advisory_xact_lock tool already used elsewhere
-- in this schema (0059's enforce_content_rate_limit, this session's
-- award_xp_for_reason fix) for exactly this class of race.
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

  -- Serializes concurrent calls for this user so the second one's check
  -- below runs after the first has committed its insert, instead of both
  -- reading "no eggs/pets yet" at the same time.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':grant_starter_egg', 0));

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
