-- ============================================================================
-- Équilibre — DB-Level Length Caps on Free-Text Content (Migration 0039)
-- ----------------------------------------------------------------------------
-- MEDIUM fix. community posts/replies (0006) correctly enforce
-- check (char_length(body) between 1 and 1000) at the DB level. journal
-- entries, wins, and checkins never got the same treatment — only
-- future_letters had one, and only in the API route (now fixed server-side
-- too, migration 0037). Since journal_entries.body feeds directly into the
-- journal-prompt Claude call with no truncation, an uncapped body is also a
-- token-cost amplification vector on top of being unbounded storage.
--
-- Caps are generous relative to real free-text journaling/reflection (tens
-- of thousands of characters is far beyond anything typed by hand) — this
-- bounds the worst case, it doesn't constrain normal use.
-- ============================================================================

-- ALTER TABLE ... ADD CONSTRAINT has no IF NOT EXISTS in Postgres, so each
-- is wrapped to no-op on a re-run instead of erroring "already exists".
do $$
begin
  alter table public.journal_entries
    add constraint journal_entries_body_length check (char_length(body) between 1 and 20000);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.wins
    add constraint wins_text_length check (char_length(text) between 1 and 2000);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.checkins
    add constraint checkins_goal_length check (goal is null or char_length(goal) <= 2000);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.checkins
    add constraint checkins_reflection_length check (reflection is null or char_length(reflection) <= 2000);
exception when duplicate_object then null;
end $$;
