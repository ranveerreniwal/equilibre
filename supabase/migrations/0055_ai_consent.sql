-- Equilibre migration 0055: server-recorded, server-enforced AI consent.
-- ----------------------------------------------------------------------------
-- lib/aiConsent.ts already asks "use AI for this?" before sending journal
-- text or a wellness summary to Anthropic — but the answer only ever lived
-- in local device storage and got passed to the API as a plain, client-
-- supplied `?aiConsent=true` query parameter, which the server trusted
-- verbatim. Any direct API call (or a tampered client) could set that flag
-- to true regardless of what the real user actually chose. This adds a real,
-- durable record of the choice — same pattern as 0053's
-- data_collection_consented_at — so the server can check its OWN truth
-- instead of trusting the caller.
--
-- Nullable boolean, not a timestamp: unlike data-collection consent (asked
-- once, permanent), AI consent can be granted, later reconsidered, and
-- changed again — null means "never decided yet" (server treats this the
-- same as declined: use the non-AI fallback).
-- ----------------------------------------------------------------------------

alter table public.profiles
  add column if not exists ai_data_consent boolean;

create or replace function public.record_ai_consent(p_granted boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Not authenticated.'; end if;
  update public.profiles set ai_data_consent = p_granted where id = v_user;
end;
$$;

revoke execute on function public.record_ai_consent(boolean) from public;
grant  execute on function public.record_ai_consent(boolean) to authenticated;
