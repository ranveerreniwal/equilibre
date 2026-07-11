-- ============================================================================
-- Équilibre — CRITICAL FIX: protect_server_columns() blocked its own RPCs (0019)
-- ----------------------------------------------------------------------------
-- Discovered while building the 7-day reflection streak reward: verified
-- empirically (temporary diagnostic in app/tabs/letter.tsx, since removed)
-- that award_xp('diag_trigger_test', 1) returned the error
-- "Protected columns (xp, petals, streak, community_banned, account_type)
-- cannot be modified by clients." and profiles.xp did NOT change.
--
-- protect_server_columns() (0002, redefined by 0008) is a plain BEFORE
-- UPDATE trigger with no exception for trusted callers — it fires on EVERY
-- update to profiles regardless of who/what issued it, including the
-- SECURITY DEFINER functions that are supposed to be the only legitimate way
-- to write these columns. Postgres triggers are not bypassed by SECURITY
-- DEFINER; only privilege CHECKS are. So every one of these has been
-- silently no-op-ing since the trigger was added:
--   award_xp()               — both the grant and the spend path (0004, 0008)
--   bump_streak()             — all three streak-advance paths (0005)
--   purchase_item_petals()    — the spend path (0008)
-- Every "+N XP" / streak-increment / petals-spend in this app has been
-- cosmetic only — profiles.xp/petals/streak never actually changed. This
-- affects everything built earlier in this project that assumed XP/streak
-- were being persisted.
--
-- Fix: SECURITY DEFINER functions run with current_user set to the
-- function's OWNER, not the caller's role — current_user differs from
-- session_user only during that elevated execution. That's exactly the
-- trust boundary this trigger needs: block a client's own direct UPDATE
-- (current_user = session_user = their authenticated role), allow the
-- vetted internal writes (current_user = the function owner, e.g. postgres).
-- No changes needed to award_xp/bump_streak/purchase_item_petals themselves.
-- ============================================================================

create or replace function public.protect_server_columns()
returns trigger language plpgsql as $$
begin
  if current_user is distinct from session_user then
    return new; -- SECURITY DEFINER context (award_xp, bump_streak, etc.) — trusted
  end if;
  if new.xp is distinct from old.xp
     or new.petals is distinct from old.petals
     or new.streak is distinct from old.streak
     or new.community_banned is distinct from old.community_banned
     or new.account_type is distinct from old.account_type then
    raise exception 'Protected columns (xp, petals, streak, community_banned, account_type) cannot be modified by clients.';
  end if;
  return new;
end;
$$;
