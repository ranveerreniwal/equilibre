-- Equilibre migration 0054: actually enforce data-collection consent.
-- ----------------------------------------------------------------------------
-- Migration 0053 added data_collection_consented_at and a way to record it,
-- but nothing checked it anywhere — lib/DataConsentGate.tsx blocks the
-- app's OWN ui, but a direct API call (or a modified client) could read and
-- write core app data regardless of whether consent was ever given. This is
-- the same structural gap that motivated 0053 in the first place (the old
-- Terms/Privacy checkbox was "real" in the UI but never recorded or checked
-- server-side) — recording consent isn't the same as enforcing it.
--
-- Scope: the tables 0053's own comment named as "the product" (check-ins,
-- journal, streak/XP) plus the other core user-generated-content tables:
-- checkins, journal_entries, wins, future_letters, goal_reflections,
-- community posts/replies, values_statements, challenges, child_locations.
-- Deliberately NOT applied to rate-limit/audit tables (content_write_attempts,
-- guardian_code_redemption_attempts, journal_prompt_generations, etc.) or to
-- profiles/guardian_codes/guardian_links themselves — those need to keep
-- working during signup and the consent flow itself, before consent exists.
--
-- BEFORE INSERT only (not UPDATE/SELECT): this gates new data collection,
-- which is the actual legal requirement ("can we collect your data") —
-- reading or amending a user's own already-existing rows isn't new
-- collection, and declining consent already routes straight to account
-- deletion (0053's comment: "no degraded mode"), so there's no scenario
-- where a user is meant to sit indefinitely in a read-only, unconsented
-- state that this would need to additionally restrict.
-- ----------------------------------------------------------------------------

create or replace function public.require_data_consent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and data_collection_consented_at is not null
  ) then
    raise exception 'Data collection consent is required before this action.';
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'checkins', 'journal_entries', 'wins', 'future_letters', 'goal_reflections',
    'posts', 'replies', 'values_statements', 'challenges', 'child_locations'
  ]
  loop
    execute format(
      'drop trigger if exists trg_require_data_consent on public.%I;
       create trigger trg_require_data_consent before insert on public.%I
       for each row execute function public.require_data_consent();',
      t, t
    );
  end loop;
end $$;
