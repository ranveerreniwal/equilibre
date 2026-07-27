-- Equilibre migration 0052: match the client-side conservative age fix (M2)
-- ----------------------------------------------------------------------------
-- migration 0051's signup consistency check used `extract(year from now()) -
-- birth_year < 18` to decide whether to force account_type to 'minor'. That
-- formula overestimates age by up to a year for anyone whose birthday
-- hasn't happened yet this calendar year — the wrong direction for a check
-- that exists to protect minors, not adults (same bug just fixed
-- client-side in lib/auth.ts's isUnder18()/meetsMinimumAge()). Subtracting
-- one extra year assumes the birthday hasn't occurred yet (the youngest
-- possible age for that birth year), matching the client-side fix exactly.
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

  if v_birth_year is not null and (extract(year from now())::int - v_birth_year - 1) < 18 then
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
