-- ============================================================================
-- Équilibre — Guardian Code Issuer Gate (Migration 0032)
-- ----------------------------------------------------------------------------
-- App Store audit fix 2/5.
--
-- guardian_codes' INSERT policy (codes_owner_all, migration 0002) only ever
-- checked `guardian_id = auth.uid()` — it never checked that the inserting
-- account was actually an adult. And redeem_guardian_code() only validated
-- that the REDEEMER is a minor, never that the code's ISSUER is an adult.
-- Net effect: a minor account could generate a "guardian code" via a plain
-- client insert (lib/family.ts's generateCode(), a direct table insert, not
-- a SECURITY DEFINER function) and have another minor redeem it — creating a
-- guardian_link where the "guardian" side is actually a peer, who would then
-- get guardian-level visibility into whatever the linked child opts to share
-- (checkins, streak, location).
--
-- Two layers, matching this app's existing defense-in-depth convention (RLS
-- plus an explicit re-check inside the SECURITY DEFINER function that acts
-- on the data, same as complete_challenge re-validates kind/ownership rather
-- than trusting RLS alone):
--   1. RLS: INSERT now additionally requires the inserting user's own
--      account_type to be 'adult'.
--   2. redeem_guardian_code(): re-checks the CODE'S issuer is an adult before
--      honoring it — closes the gap retroactively for any code already
--      generated before this migration, not just future ones.
-- ============================================================================

drop policy if exists codes_owner_all on public.guardian_codes;

-- Split from the old single "for all" policy so INSERT can carry the extra
-- adult-only check without affecting select/update/delete, which only ever
-- needed ownership. Each drop-then-create so this migration is safe to
-- re-run regardless of whether it already partially applied.
drop policy if exists codes_owner_select on public.guardian_codes;
create policy codes_owner_select on public.guardian_codes
  for select using (guardian_id = auth.uid());

drop policy if exists codes_owner_insert on public.guardian_codes;
create policy codes_owner_insert on public.guardian_codes
  for insert with check (
    guardian_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and account_type = 'adult')
  );

drop policy if exists codes_owner_update on public.guardian_codes;
create policy codes_owner_update on public.guardian_codes
  for update using (guardian_id = auth.uid()) with check (guardian_id = auth.uid());

drop policy if exists codes_owner_delete on public.guardian_codes;
create policy codes_owner_delete on public.guardian_codes
  for delete using (guardian_id = auth.uid());

create or replace function public.redeem_guardian_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_code   public.guardian_codes%rowtype;
  v_child  uuid := auth.uid();
  v_link   uuid;
begin
  if v_child is null then
    raise exception 'Not authenticated.';
  end if;

  -- Caller must be a minor.
  if not exists (select 1 from public.profiles where id = v_child and account_type = 'minor') then
    raise exception 'Only under-18 accounts can redeem a guardian code.';
  end if;

  -- Lock the code row to prevent double-redeem races.
  select * into v_code from public.guardian_codes
    where code = p_code for update;

  if not found then
    raise exception 'Invalid code.';
  end if;
  if v_code.redeemed_by is not null then
    raise exception 'This code has already been used.';
  end if;
  if v_code.expires_at < now() then
    raise exception 'This code has expired.';
  end if;

  -- The code's issuer must actually be an adult account — closes the gap
  -- retroactively for codes generated before the INSERT policy above
  -- existed, not just new ones.
  if not exists (select 1 from public.profiles where id = v_code.guardian_id and account_type = 'adult') then
    raise exception 'Invalid code.';
  end if;

  update public.guardian_codes
    set redeemed_by = v_child, redeemed_at = now()
    where code = p_code;

  insert into public.guardian_links (guardian_id, child_id)
    values (v_code.guardian_id, v_child)
    on conflict (guardian_id, child_id) do nothing
    returning id into v_link;

  -- Mark the child as linked.
  update public.profiles set link_mode = 'linked' where id = v_child;

  return v_link;
end;
$$;
