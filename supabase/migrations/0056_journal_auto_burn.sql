-- ============================================================================
-- Equilibre — Journal Data Auto-Burn (Migration 0056)
-- ----------------------------------------------------------------------------
-- Feature request: let a user mark a journal entry to auto-delete 24 hours
-- after writing it — a safe space to vent without a permanent record. Journal
-- entries are already owner-only with no guardian policy (migration 0003), so
-- this only ever affects what the writer themselves can see later.
--
-- burn_at is nullable: null means "keep forever" (today's default, unchanged
-- behavior for every existing row and every entry saved without opting in).
-- The client sets it directly on insert (now() + 24h) the same way
-- crisis_flag is already "set locally by the client" per this table's own
-- original comment — there's no other party whose safety depends on this
-- value being tamper-proof, only the writer's own later view of their own row.
--
-- Two-layer enforcement, matching the prune-on-write pattern already used for
-- child_locations (migration 0038) rather than introducing pg_cron, which
-- nothing else in this schema uses:
--   1. Read-time filter in lib/actions.ts's listJournal() — guarantees a
--      burned entry never renders again after its time is up, even the
--      instant it expires, regardless of whether anything has pruned it yet.
--   2. This trigger — opportunistically deletes the user's own already-
--      expired burned entries every time they save a new one, so the table
--      doesn't accumulate dead rows forever.
-- ============================================================================

alter table public.journal_entries
  add column if not exists burn_at timestamptz;

create or replace function public.prune_burned_journal_entries()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.journal_entries
  where user_id = new.user_id
    and burn_at is not null
    and burn_at < now()
    and id != new.id;
  return new;
end;
$$;

drop trigger if exists prune_burned_journal_entries_trg on public.journal_entries;
create trigger prune_burned_journal_entries_trg
  after insert on public.journal_entries
  for each row execute function public.prune_burned_journal_entries();
