-- ============================================================================
-- Équilibre — Challenge Creation: validation + generation cap (Migration 0016)
-- ----------------------------------------------------------------------------
-- Two server-enforced gates on creating a challenge, both unbypassable
-- because challenges has no direct INSERT policy (0015):
--
--   1. Manual add must look like a genuine challenge, not blank/junk.
--   2. AI-fallback generation is capped at AI_GENERATION_DAILY_CAP (3) per
--      user per real calendar day, tracked by a small append-only log table
--      (same pattern as xp_ledger backing award_xp's daily cap).
--
-- The challenge pool/text itself stays client-side (app/tabs/index.tsx's
-- CHALLENGE_POOL) — it's flavor text, not sensitive, so there's no need to
-- duplicate it in SQL. generate_challenges() just validates the cap and
-- records what the client picked; it trusts the TEXT content the same way
-- add_manual_challenge does (through is_genuine_challenge_text), so a
-- tampered client still can't insert junk even via this path.
-- ============================================================================

create or replace function public.is_genuine_challenge_text(p_text text)
returns boolean
language sql
immutable
as $$
  select
    length(trim(p_text)) between 3 and 200
    and trim(p_text) ~ '[a-zA-Z]'
    and trim(p_text) !~ '^(.)\1*$';
$$;

create or replace function public.add_manual_challenge(p_text text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_genuine_challenge_text(p_text) then
    raise exception 'That doesn''t look like a real challenge yet — describe what you''ll actually do.';
  end if;
  insert into public.challenges (user_id, text, source, kind)
  values (auth.uid(), trim(p_text), 'manual', 'manual')
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.add_manual_challenge(text) to authenticated;

-- Append-only log of generation button-presses (not challenge rows — one
-- press generates ~3 challenges but counts once toward the daily cap).
create table public.challenge_generations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.challenge_generations enable row level security;
-- No policies at all: only SECURITY DEFINER functions ever touch this table.

create or replace function public.challenge_generations_remaining_today()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, 3 - count(*)::int)  -- AI_GENERATION_DAILY_CAP = 3 (the one place to change this)
  from public.challenge_generations
  where user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'utc');
$$;
grant execute on function public.challenge_generations_remaining_today() to authenticated;

-- p_items: array of challenge text strings the client picked from its local
-- pool. Returns the inserted challenge ids. Raises if the daily cap is hit or
-- any item fails the same genuine-text check manual add uses.
create or replace function public.generate_challenges(p_items text[])
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_remaining int;
  v_item text;
  v_id uuid;
begin
  v_remaining := public.challenge_generations_remaining_today();
  if v_remaining <= 0 then
    raise exception 'Daily generation limit reached — try again after midnight UTC.';
  end if;

  foreach v_item in array p_items loop
    if not public.is_genuine_challenge_text(v_item) then
      raise exception 'Generated challenge text was invalid.';
    end if;
  end loop;

  insert into public.challenge_generations (user_id) values (auth.uid());

  foreach v_item in array p_items loop
    insert into public.challenges (user_id, text, source, kind)
    values (auth.uid(), trim(v_item), 'ai', 'manual')
    returning id into v_id;
    return next v_id;
  end loop;
  return;
end;
$$;
grant execute on function public.generate_challenges(text[]) to authenticated;
