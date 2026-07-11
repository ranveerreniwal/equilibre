-- ============================================================================
-- Équilibre — Real Community Likes (Migration 0022)
-- ----------------------------------------------------------------------------
-- community.tsx's like count was entirely fabricated: baseLikeCount(id) =
-- 5 + hash(postId) % 40 — every viewer saw the same made-up number for a
-- given post, with only the viewer's own +1 toggle (stored locally, per
-- device) ever being real. This replaces it with a genuine table.
--
-- RLS only lets a user see/insert/delete THEIR OWN like row (so the client
-- can know "did I like this"), never the full list of who liked what —
-- aggregate counts across all users come from post_like_counts(), a
-- SECURITY DEFINER function that returns counts only, preserving the
-- anonymity model already used for pseudonyms in this feed.
-- ============================================================================

create table public.post_likes (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);
alter table public.post_likes enable row level security;

create policy post_likes_owner_select on public.post_likes
  for select using (user_id = auth.uid());
create policy post_likes_owner_insert on public.post_likes
  for insert with check (user_id = auth.uid());
create policy post_likes_owner_delete on public.post_likes
  for delete using (user_id = auth.uid());

create index post_likes_post_idx on public.post_likes (post_id);

create or replace function public.post_like_counts(p_post_ids uuid[])
returns table (post_id uuid, count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select pl.post_id, count(*) as count
  from public.post_likes pl
  where pl.post_id = any(p_post_ids)
  group by pl.post_id;
$$;
grant execute on function public.post_like_counts(uuid[]) to authenticated;
