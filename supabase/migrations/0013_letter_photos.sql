-- ============================================================================
-- Équilibre — Letter Photos (Migration 0013)
-- ----------------------------------------------------------------------------
-- Adds photo attachments to "Letter to future me", sealed the same way body
-- is: genuinely unreadable before unlock_at, not just hidden client-side.
--
-- Storage path convention: letter-photos/{user_id}/{letter_id}/{filename}
--
-- No service-role key is used or needed anywhere in this project (none is
-- configured — see backend/lib/authed.ts), so the unlock check has to live in
-- Postgres RLS itself. Storage policies CAN reference other tables in their
-- USING clause, so the SELECT policy below joins straight to future_letters
-- and checks unlock_at there — the same authenticated client that uploads a
-- photo can later call storage.createSignedUrl() for it directly, once (and
-- only once) the owning letter has unlocked.
-- ============================================================================

alter table public.future_letters add column if not exists photo_paths text[] not null default '{}';

insert into storage.buckets (id, name, public)
values ('letter-photos', 'letter-photos', false)
on conflict (id) do nothing;

-- Owner can upload under their own uid folder.
create policy letter_photos_owner_insert on storage.objects
  for insert with check (
    bucket_id = 'letter-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Owner can read (and therefore sign a URL for) a photo ONLY once the letter
-- it belongs to has unlocked. This is the real seal for photos — nothing
-- client-side enforces it.
create policy letter_photos_read_when_unlocked on storage.objects
  for select using (
    bucket_id = 'letter-photos'
    and exists (
      select 1 from public.future_letters fl
      where fl.id::text = (storage.foldername(name))[2]
        and fl.user_id = auth.uid()
        and fl.unlock_at <= now()
    )
  );

-- Owner can delete their own letter photos (symmetry with letters_owner_delete).
create policy letter_photos_owner_delete on storage.objects
  for delete using (
    bucket_id = 'letter-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- my_letters() must be dropped and recreated (not just replaced) because its
-- return shape is changing — Postgres won't let CREATE OR REPLACE alter a
-- function's return columns.
drop function if exists public.my_letters();
create or replace function public.my_letters()
returns table (id uuid, created_at timestamptz, unlock_at timestamptz, unlocked boolean, body text, photo_paths text[])
language sql stable security definer set search_path = public as $$
  select
    fl.id,
    fl.created_at,
    fl.unlock_at,
    fl.unlock_at <= now() as unlocked,
    case when fl.unlock_at <= now() then fl.body else null end as body,
    case when fl.unlock_at <= now() then fl.photo_paths else '{}'::text[] end as photo_paths
  from public.future_letters fl
  where fl.user_id = auth.uid()
  order by fl.created_at desc;
$$;
grant execute on function public.my_letters() to authenticated;
