-- ============================================================================
-- Équilibre — App-Observable Challenge Auto-Complete (Migration 0018)
-- ----------------------------------------------------------------------------
-- journal/mood/breathe/win-kind challenges complete themselves the moment the
-- real corresponding action happens elsewhere in the app — the action IS the
-- evidence, so no reflection tap is needed (unlike manual-kind challenges).
--
-- Refactors complete_challenge's XP/anti-farming math into a shared internal
-- helper so auto-completion goes through the identical daily-count,
-- diminishing-returns, 60/day-cap logic as manual completion — one combined
-- budget across both paths, not two separate ones a user could stack.
--
-- ensure_daily_observable_challenge() seeds one random observable challenge
-- per user per day (only if none exists yet today) so there's always
-- something auto-completable to do — called from the Home screen alongside
-- the existing challenge list load.
-- ============================================================================

create or replace function public._complete_challenge_core(p_challenge_id uuid, p_reflection jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
  v_count_today int;
  v_base_xp int;
  v_day_awarded int;
  v_room int;
  v_award int;
  v_actual int;
begin
  select count(*) into v_count_today
  from public.challenges
  where user_id = auth.uid() and completed_at is not null and completed_at >= v_day_start;

  v_base_xp := case v_count_today
    when 0 then 15 when 1 then 12 when 2 then 9 when 3 then 6 else 3
  end;

  select coalesce(sum(xp_awarded), 0) into v_day_awarded
  from public.challenges
  where user_id = auth.uid() and completed_at >= v_day_start;

  v_room := greatest(0, 60 - v_day_awarded); -- CHALLENGE_XP_DAILY_CAP = 60
  v_award := least(v_base_xp, v_room);

  if v_award > 0 then
    select public.award_xp(v_award, 'challenge') into v_actual;
  else
    v_actual := 0;
  end if;

  update public.challenges
  set completed_at = now(), reflection = p_reflection, xp_awarded = v_actual
  where id = p_challenge_id;

  return v_actual;
end;
$$;
-- Not granted to authenticated — internal helper, reached only through the
-- two SECURITY DEFINER entry points below.

create or replace function public.complete_challenge(p_challenge_id uuid, p_reflection jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_kind text;
  v_completed_at timestamptz;
begin
  select user_id, kind, completed_at into v_owner, v_kind, v_completed_at
  from public.challenges where id = p_challenge_id;

  if v_owner is null or v_owner <> auth.uid() then raise exception 'Challenge not found.'; end if;
  if v_kind <> 'manual' then raise exception 'This challenge auto-completes — nothing to confirm here.'; end if;
  if v_completed_at is not null then raise exception 'Already completed.'; end if;
  if p_reflection is null or p_reflection = '{}'::jsonb then raise exception 'A reflection answer is required.'; end if;

  return public._complete_challenge_core(p_challenge_id, p_reflection);
end;
$$;
grant execute on function public.complete_challenge(uuid, jsonb) to authenticated;

create or replace function public.auto_complete_challenges(p_kind text)
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
begin
  for v_id in
    select id from public.challenges
    where user_id = auth.uid() and kind = p_kind and completed_at is null and created_at >= v_day_start
  loop
    perform public._complete_challenge_core(v_id, jsonb_build_object('auto', true));
    return next v_id;
  end loop;
  return;
end;
$$;
grant execute on function public.auto_complete_challenges(text) to authenticated;

create or replace function public.ensure_daily_observable_challenge()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc');
  v_exists boolean;
  v_kind text;
  v_text text;
begin
  select exists(
    select 1 from public.challenges
    where user_id = auth.uid() and kind <> 'manual' and created_at >= v_day_start
  ) into v_exists;
  if v_exists then return; end if;

  v_kind := (array['journal', 'mood', 'breathe', 'win'])[floor(random() * 4 + 1)];
  v_text := case v_kind
    when 'journal' then 'Write a journal entry today'
    when 'mood' then 'Log today''s mood'
    when 'breathe' then 'Do a quick breathing exercise'
    else 'Log a win, big or small'
  end;

  insert into public.challenges (user_id, text, source, kind)
  values (auth.uid(), v_text, 'ai', v_kind);
end;
$$;
grant execute on function public.ensure_daily_observable_challenge() to authenticated;
