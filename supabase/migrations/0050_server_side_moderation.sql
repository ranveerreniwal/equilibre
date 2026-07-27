-- Equilibre migration 0050: server-side community content moderation (C8/L3)
-- ----------------------------------------------------------------------------
-- lib/moderation.ts's moderateText() runs entirely on the client — real, but
-- trivially bypassable by calling the Supabase REST API directly with a
-- forged post, same class of bypass this schema has closed everywhere else
-- (guardian consent, streak/XP, age gates). This adds the same patterns as a
-- BEFORE INSERT trigger on posts/replies, so a direct API call gets the same
-- rejection the app's own UI already gives.
--
-- All four client categories are mirrored here, including selfharm — this
-- doesn't remove the "redirect to Support" behavior, which is a client-side
-- UX response to moderateText() returning blocked:true, not something tied
-- to whether the row actually gets inserted. In normal operation the client
-- already intercepts a self-harm-flagged message before ever calling the
-- API; this trigger is purely the backstop for a bypassed/forged request.
--
-- Postgres's regex dialect (Advanced Regular Expressions) uses \y for a word
-- boundary, not \b (which means backspace here) — patterns below are ported
-- from lib/moderation.ts's PATTERNS with that one syntax change.
-- ----------------------------------------------------------------------------

create or replace function public.moderate_post_body()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_patterns text[] := array[
    -- selfharm
    '\ykill(ing)?\s+myself\y', '\yend(ing)?\s+(it|my life)\y', '\ysuicid',
    '\ywant\s+to\s+die\y', '\yself[-\s]?harm', '\yhurt(ing)?\s+myself\y',
    '\yno\s+reason\s+to\s+(live|go on)\y', '\ycan''?t\s+go\s+on\y',
    -- harassment
    '\ykill\s+yourself\y', '\ykys\y', '\yi\s+hate\s+you\y',
    '\yyou''?re\s+(so\s+)?(stupid|worthless|pathetic|ugly)\y', '\ynobody\s+likes\s+you\y',
    -- sexual
    '\ynudes?\y', '\ysend\s+pics?\y', '\ynaked\y', '\yporn',
    -- profanity
    '\yf+u+c+k+', '\ys+h+i+t+', '\yb+i+t+c+h+', '\ya+s+s+h+o+l+e+'
  ];
  v_pat text;
begin
  foreach v_pat in array v_patterns loop
    if new.body ~* v_pat then
      raise exception 'This can''t be posted right now — if you''re struggling, please reach out for support (see the lifering icon on any screen).';
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists moderate_posts_body on public.posts;
create trigger moderate_posts_body before insert on public.posts
  for each row execute function public.moderate_post_body();

drop trigger if exists moderate_replies_body on public.replies;
create trigger moderate_replies_body before insert on public.replies
  for each row execute function public.moderate_post_body();
