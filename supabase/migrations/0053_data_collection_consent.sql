-- Equilibre migration 0053: explicit data-collection consent
-- ----------------------------------------------------------------------------
-- New privacy-law requirements call for a distinct, standalone "I consent to
-- the collection and use of my data" toggle — separate from the existing
-- "I agree to the Terms of Service and Privacy Policy" checkbox at signup
-- (which was also never recorded server-side at all: `agreed` in
-- app/auth/adult.tsx / app/auth/minor.tsx was pure client-side gate state,
-- with nothing durable proving consent was ever given). This column is that
-- durable record for both: new signups set it immediately, and existing
-- accounts (created before this requirement existed) get null here until
-- they pass through the one-time re-consent gate (lib/DataConsentGate.tsx).
--
-- Declining isn't offered as a degraded mode — core app data (check-ins,
-- journal, streak, XP) IS the product, so unlike the AI-specific consent
-- (lib/aiConsent.ts, which has a genuine non-AI fallback), there's no
-- reduced-functionality path here. Declining routes to the existing account
-- deletion flow (app/api/delete-account+api.ts) instead.
-- ----------------------------------------------------------------------------

alter table public.profiles
  add column if not exists data_collection_consented_at timestamptz;

-- New signups: handle_new_user() now also reads data_collection_consent
-- from signup metadata (set by the client's new required checkbox) and
-- records the timestamp immediately, alongside the existing account_type/
-- link_mode/birth_year handling from migration 0052.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_type account_type;
  v_mode minor_link_mode;
  v_birth_year int;
  v_data_consent boolean;
begin
  v_type := coalesce((new.raw_user_meta_data->>'account_type')::account_type, 'adult');
  v_mode := nullif(new.raw_user_meta_data->>'link_mode','')::minor_link_mode;
  v_birth_year := nullif(new.raw_user_meta_data->>'birth_year','')::int;
  v_data_consent := coalesce((new.raw_user_meta_data->>'data_collection_consent')::boolean, false);

  if v_birth_year is not null and (extract(year from now())::int - v_birth_year - 1) < 18 then
    v_type := 'minor';
    if v_mode is null then
      v_mode := 'independent';
    end if;
  end if;

  insert into public.profiles (id, account_type, display_name, link_mode, birth_year, data_collection_consented_at)
  values (
    new.id,
    v_type,
    coalesce(new.raw_user_meta_data->>'display_name', 'Friend'),
    v_mode,
    v_birth_year,
    case when v_data_consent then now() else null end
  );
  return new;
end;
$$;

-- Existing users: called from the one-time re-consent gate. Records
-- consent for whoever is calling it right now — auth.uid() is the whole
-- point, never a client-supplied id.
create or replace function public.record_data_collection_consent()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  update public.profiles set data_collection_consented_at = now() where id = v_user;
end;
$$;

revoke execute on function public.record_data_collection_consent() from public;
grant  execute on function public.record_data_collection_consent() to authenticated;
