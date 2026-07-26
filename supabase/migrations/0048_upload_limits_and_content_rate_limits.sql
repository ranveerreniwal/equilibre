-- Equilibre migration 0048: upload validation + content rate limiting
-- ----------------------------------------------------------------------------
-- Two gaps from the security audit:
--
-- 1. The letter-photos bucket (migration 0013) had no file_size_limit or
--    allowed_mime_types — the client always compresses to JPEG, but that's
--    the client being polite, not the server enforcing anything. Someone
--    with a valid session calling storage.upload() directly could push an
--    arbitrarily large or mislabeled file into their own folder.
--
-- 2. Posts, replies, checkins, wins, and journal_entries all have content
--    caps but no frequency limit — same class of gap already fixed for
--    location writes in migration 0038 (record_location's
--    location_write_attempts table), just not extended to these tables at
--    the time. Same pattern, reused rather than reinvented: a small sliding-
--    window attempts table plus a generic BEFORE INSERT trigger, so existing
--    client code (plain .insert() calls) needs zero changes — inserts past
--    the limit just start failing with a clear message, same as any other
--    check-constraint or RLS rejection today.
-- ----------------------------------------------------------------------------

-- 1. Storage: enforce size + type at the bucket level (Supabase Storage API
-- checks these itself on every upload — nothing in app code needs to change).
update storage.buckets
set file_size_limit = 5242880, -- 5MB; a quality:0.5 JPEG from ImagePicker is a few hundred KB
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/heic', 'image/heif']
where id = 'letter-photos';

-- 2. Content rate limiting.
create table if not exists public.content_write_attempts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  table_name text not null,
  created_at timestamptz not null default now()
);
alter table public.content_write_attempts enable row level security;
-- No policies at all: only the trigger function below (SECURITY DEFINER)
-- ever touches this table, same reasoning as location_write_attempts (0038).

create index if not exists content_write_attempts_lookup
  on public.content_write_attempts (user_id, table_name, created_at);

-- One generic trigger function shared by every guarded table, rather than
-- five near-identical copies. The owner column differs per table
-- (posts/replies use author_id; checkins/wins/journal_entries use user_id),
-- so it's read generically off the row instead of hardcoded per call site.
create or replace function public.enforce_content_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner  uuid;
  v_limit  int;
  v_window interval := interval '10 minutes';
  v_cnt    int;
begin
  v_owner := coalesce(
    (to_jsonb(new)->>'author_id')::uuid,
    (to_jsonb(new)->>'user_id')::uuid
  );
  if v_owner is null then
    raise exception 'Could not determine content owner for rate limiting.';
  end if;

  -- Generous enough that no real usage pattern in this app ever approaches
  -- it (a human doing today's actual check-in/post/journal entry), tight
  -- enough to stop a scripted flood.
  v_limit := case TG_TABLE_NAME
    when 'posts' then 10
    else 20
  end;

  select count(*) into v_cnt
  from public.content_write_attempts
  where user_id = v_owner and table_name = TG_TABLE_NAME and created_at >= now() - v_window;

  if v_cnt >= v_limit then
    raise exception 'Too many % — please slow down and try again in a few minutes.', TG_TABLE_NAME;
  end if;

  insert into public.content_write_attempts (user_id, table_name) values (v_owner, TG_TABLE_NAME);
  return new;
end;
$$;

drop trigger if exists rate_limit_posts on public.posts;
create trigger rate_limit_posts before insert on public.posts
  for each row execute function public.enforce_content_rate_limit();

drop trigger if exists rate_limit_replies on public.replies;
create trigger rate_limit_replies before insert on public.replies
  for each row execute function public.enforce_content_rate_limit();

drop trigger if exists rate_limit_checkins on public.checkins;
create trigger rate_limit_checkins before insert on public.checkins
  for each row execute function public.enforce_content_rate_limit();

drop trigger if exists rate_limit_wins on public.wins;
create trigger rate_limit_wins before insert on public.wins
  for each row execute function public.enforce_content_rate_limit();

drop trigger if exists rate_limit_journal_entries on public.journal_entries;
create trigger rate_limit_journal_entries before insert on public.journal_entries
  for each row execute function public.enforce_content_rate_limit();
