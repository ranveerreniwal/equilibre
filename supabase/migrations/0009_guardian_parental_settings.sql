-- ============================================================================
-- Équilibre — Guardian Parental Settings (Migration 0009)
-- ----------------------------------------------------------------------------
-- ORIGINAL.html's "Parental controls" screen exposes a screen-time goal, a
-- bedtime, and a "require Deep Focus daily" toggle — but as a LOCAL PIN
-- device-lock, unrelated to the real guardian_links account system. Per
-- product decision, these settings attach to the real guardian link instead
-- (more secure than a PIN anyone holding the phone could set), so a guardian
-- sets them for a specific linked child, and the child can see (not change)
-- them — the reverse of the existing share_* consent flags, which only the
-- child may change. A trigger keeps each side able to write only its own
-- columns on the same row.
-- ============================================================================

alter table public.guardian_links
  add column if not exists screen_goal_minutes int check (screen_goal_minutes is null or screen_goal_minutes > 0),
  add column if not exists bedtime time,
  add column if not exists require_deep_focus_daily boolean not null default false;

-- Guardian may update these settings on links they own.
create policy links_guardian_settings on public.guardian_links
  for update using (guardian_id = auth.uid()) with check (guardian_id = auth.uid());

-- Keep each side confined to its own columns: a guardian-driven update may
-- not touch the child's consent flags, and a child-driven update (existing
-- links_child_consent policy) may not touch the guardian's settings.
create or replace function public.protect_guardian_link_columns()
returns trigger language plpgsql as $$
begin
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

create trigger guardian_links_protect
  before update on public.guardian_links
  for each row execute function public.protect_guardian_link_columns();
