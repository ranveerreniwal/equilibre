-- ============================================================================
-- Équilibre — Community Display Alias (Migration 0011)
-- ----------------------------------------------------------------------------
-- ORIGINAL.html lets a user pick (and change) their own anonymous display
-- name in Community, moderated before saving. This app previously computed a
-- deterministic pseudonym from author_id client-side — anonymous, but not
-- user-controlled, and also sidestepped a real gap: profiles has NO policy
-- letting one user read another's row at all (only self-read + the
-- SECURITY-DEFINER guardian functions from migration 0007), so the existing
-- `author:profiles(display_name)` join in listFeed() has always silently
-- returned null for anyone else's posts. This migration adds a real,
-- deliberately narrow function that exposes ONLY the chosen alias — nothing
-- else about another user's profile becomes readable.
-- ============================================================================

alter table public.profiles
  add column if not exists community_alias text check (community_alias is null or char_length(community_alias) between 2 and 24);

create or replace function public.community_alias_for(p_ids uuid[])
returns table (id uuid, community_alias text)
language sql stable security definer set search_path = public as $$
  select p.id, p.community_alias from public.profiles p where p.id = any(p_ids);
$$;
