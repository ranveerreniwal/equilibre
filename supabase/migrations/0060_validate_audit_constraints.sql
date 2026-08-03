-- ============================================================================
-- Equilibre migration 0060: M-13 (July 31, 2026 security audit) — VALIDATE
-- the four NOT VALID constraints added by migration 0049 (and the
-- profiles_focus_areas_valid one re-added by 0059), now that they've been
-- enforced against every NEW write for a while.
--
-- RUN THIS ONLY AFTER 0059 HAS BEEN APPLIED SUCCESSFULLY, AND AS ITS OWN
-- PASTE — deliberately kept out of 0059 itself. VALIDATE CONSTRAINT scans
-- every existing row and fails the whole statement (and, in the Supabase SQL
-- Editor, the whole implicit transaction) if any pre-existing row violates
-- it. Nothing here has been checked against live data — that data was never
-- available to Claude to read (no exec_sql RPC, no service-role key in this
-- environment) — so if any statement below errors, the fix is to find and
-- correct (or delete) the offending row(s) first, then re-run just that
-- ALTER TABLE line on its own.
-- ============================================================================

alter table public.profiles validate constraint profiles_birth_year_bounds;
alter table public.profiles validate constraint profiles_focus_areas_valid;
alter table public.child_locations validate constraint child_locations_lat_range;
alter table public.child_locations validate constraint child_locations_lng_range;

-- Also validates the three NOT VALID constraints added in migration 0059
-- itself, for the same reason — safe to include here since they're brand
-- new and any violation would only ever come from data written after 0059
-- was applied (which the constraint's own trigger would already have
-- rejected), but kept separate from 0059 for the same rollback-safety
-- reasoning as above.
alter table public.future_letters validate constraint future_letters_unlock_at_future;
alter table public.profiles validate constraint profiles_display_name_length;
alter table public.child_locations validate constraint child_locations_accuracy_positive;
