-- ============================================================================
-- Équilibre — Community (Migration 0006)
-- ----------------------------------------------------------------------------
-- A calm, non-comparative community feed. Per the "antisocial UX mandate" there
-- are NO public follower counts, no like tallies, no leaderboards. Just posts
-- and threaded replies. Banned users cannot write (enforced by RLS using the
-- profiles.community_banned flag), which is the server-side truth behind the
-- greyed-out button + red banner in the UI.
-- ============================================================================

create table public.posts (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references public.profiles(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 1000),
  created_at  timestamptz not null default now()
);
alter table public.posts enable row level security;

create table public.replies (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 1000),
  created_at  timestamptz not null default now()
);
alter table public.replies enable row level security;

-- Helper: is the current user banned from the community?
create or replace function public.is_banned()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select community_banned from public.profiles where id = auth.uid()),
    true  -- fail closed: if no profile, treat as unable to post
  );
$$;

-- Everyone signed in can READ the feed.
create policy posts_read on public.posts
  for select using (auth.uid() is not null);
create policy replies_read on public.replies
  for select using (auth.uid() is not null);

-- Only NON-banned users may write, and only as themselves.
create policy posts_write on public.posts
  for insert with check (author_id = auth.uid() and not public.is_banned());
create policy replies_write on public.replies
  for insert with check (author_id = auth.uid() and not public.is_banned());

-- Authors can delete their own content.
create policy posts_delete on public.posts
  for delete using (author_id = auth.uid());
create policy replies_delete on public.replies
  for delete using (author_id = auth.uid());

create index posts_recent_idx on public.posts (created_at desc);
create index replies_by_post_idx on public.replies (post_id, created_at asc);
