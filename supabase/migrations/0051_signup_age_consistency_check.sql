-- Equilibre migration 0051: signup-time account_type consistency check (C9/M3)
-- ----------------------------------------------------------------------------
-- raw_user_meta_data is entirely client-controlled at signUp() time — a
-- modified client could send account_type: 'adult' with a birth_year that
-- actually indicates a minor, bypassing every minor protection (guardian
-- linking, no-adult-content-assumptions, etc.) with nothing server-side ever
-- checking the two claims against each other.
--
-- Fix here: if a birth_year IS present and implies under-18, force
-- account_type to 'minor' server-side regardless of what was claimed, and
-- default link_mode to 'independent' if none was supplied (so the insert
-- doesn't fail the existing minor_has_link_mode CHECK constraint). A coarse
-- year-only comparison is used deliberately — the direction of any error
-- this introduces is the SAFE one (someone who turns 18 later this calendar
-- year is treated as a minor for a few extra months, not the reverse).
--
-- IMPORTANT REMAINING GAP, not fixed here: this only catches a bypass on the
-- MINOR signup flows, which are the only ones that ever collect birth_year
-- at all. The adult flow (lib/auth.ts's adultSignUp) never asks for a birth
-- year, so a minor going through the ADULT flow directly leaves no signal
-- for any server-side check to catch — there's no birth_year to contradict.
-- Closing that fully would mean collecting birth_year in the adult flow too,
-- which changes that flow's UX for every adult user — a product decision,
-- not something to change unilaterally as part of a security patch.
-- ----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_type account_type;
  v_mode minor_link_mode;
  v_birth_year int;
begin
  v_type := coalesce((new.raw_user_meta_data->>'account_type')::account_type, 'adult');
  v_mode := nullif(new.raw_user_meta_data->>'link_mode','')::minor_link_mode;
  v_birth_year := nullif(new.raw_user_meta_data->>'birth_year','')::int;

  if v_birth_year is not null and (extract(year from now())::int - v_birth_year) < 18 then
    v_type := 'minor';
    if v_mode is null then
      v_mode := 'independent';
    end if;
  end if;

  insert into public.profiles (id, account_type, display_name, link_mode, birth_year)
  values (
    new.id,
    v_type,
    coalesce(new.raw_user_meta_data->>'display_name', 'Friend'),
    v_mode,
    v_birth_year
  );
  return new;
end;
$$;
