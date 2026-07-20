-- ============================================================================
-- Équilibre — Guardian Link Identity Pin (Migration 0033)
-- ----------------------------------------------------------------------------
-- CRITICAL fix. guardian_links has two permissive UPDATE policies:
--   links_child_consent    (child_id = auth.uid())   -- 0002
--   links_guardian_settings (guardian_id = auth.uid()) -- 0009
-- Postgres OR's multiple permissive policies on the same command, and
-- evaluates USING and WITH CHECK independently — a row update only needs
-- ANY applicable policy to pass USING and ANY applicable policy to pass
-- WITH CHECK, not the same one for both. Neither policy's clauses restrict
-- guardian_id/child_id, so a guardian on one legitimate link could run
--   PATCH guardian_links?id=eq.<their-link> { "child_id": "<victim-uuid>" }
-- and links_guardian_settings alone satisfies both USING and WITH CHECK
-- (it never inspects child_id), silently re-pointing the link at a user
-- who never consented. Symmetric bug let a minor attach an arbitrary
-- unverified account as their "guardian" by moving guardian_id instead —
-- exactly the vulnerability 0032 closed for INSERT, reopened here via
-- UPDATE, a path 0032 never touched.
--
-- protect_guardian_link_columns() (0009) already fires on every UPDATE to
-- this table; it just never looked at the identity columns themselves.
-- This migration adds that check, unconditionally, before either side's
-- existing column checks — guardian_id/child_id become immutable after
-- insert for every caller, including the row owner. Reassigning a link's
-- parties is a security-relevant operation with no legitimate client use
-- case, so it isn't reintroduced as a first-class op here — a new link
-- should be created (via redeem_guardian_code, which independently
-- re-validates the issuer's account_type at redemption time) and the old
-- one deleted, not repointed in place.
-- ============================================================================

create or replace function public.protect_guardian_link_columns()
returns trigger language plpgsql as $$
begin
  if new.guardian_id is distinct from old.guardian_id
     or new.child_id is distinct from old.child_id then
    raise exception 'guardian_links.guardian_id and child_id cannot be changed after creation.';
  end if;

  if auth.uid() = new.guardian_id then
    if new.share_streak is distinct from old.share_streak
       or new.share_checkins is distinct from old.share_checkins
       or new.share_location is distinct from old.share_location then
      raise exception 'Only the child can change sharing consent.';
    end if;
  elsif auth.uid() = new.child_id then
    if new.screen_goal_minutes is distinct from old.screen_goal_minutes
       or new.bedtime is distinct from old.bedtime
       or new.require_deep_focus_daily is distinct from old.require_deep_focus_daily then
      raise exception 'Only the guardian can change these settings.';
    end if;
  end if;
  return new;
end;
$$;

-- Trigger definition (0009) is unchanged — CREATE OR REPLACE FUNCTION above
-- is sufficient since the trigger references the function by name, not body.
