-- ============================================================================
-- Équilibre — Database Linter Follow-Up (Migration 0041)
-- ----------------------------------------------------------------------------
-- Two gaps found by re-running the Supabase database linter after 0026:
--
-- 1. protect_guardian_link_columns() lost its pinned search_path. Migration
--    0026 set it, but migration 0033 (guardian-link identity pin) did
--    `create or replace function ...` to add a new check and didn't re-specify
--    `set search_path` in that CREATE — which resets it, since a function's
--    SET config is part of the definition being replaced, unlike GRANTs which
--    persist across a replace. Re-pinning it here.
--
-- 2. 12 functions added in migrations 0027-0038 (all written after 0026) were
--    never brought into 0026's grant scheme, so they still carry Postgres's
--    default EXECUTE ... TO PUBLIC. Same fix as 0026: revoke from PUBLIC
--    (the only way to actually remove anon's inherited access), then
--    re-grant to authenticated only where the app calls it as a signed-in
--    user. handle_new_user() is trigger-only (public.on_auth_user_created
--    fires it) and is never called directly by any client — it gets no
--    re-grant at all, matching 0026's Bucket C treatment for internal-only
--    functions.
-- ============================================================================

alter function public.protect_guardian_link_columns() set search_path = public, pg_temp;

-- Bucket B — authenticated only.
revoke execute on function public.journal_prompt_generations_remaining_today() from public;
grant  execute on function public.journal_prompt_generations_remaining_today() to authenticated;

revoke execute on function public.log_journal_prompt_generation() from public;
grant  execute on function public.log_journal_prompt_generation() to authenticated;

revoke execute on function public.log_verification_question_generation() from public;
grant  execute on function public.log_verification_question_generation() to authenticated;

revoke execute on function public.log_weekly_reflection_generation() from public;
grant  execute on function public.log_weekly_reflection_generation() to authenticated;

revoke execute on function public.verification_question_generations_remaining_today() from public;
grant  execute on function public.verification_question_generations_remaining_today() to authenticated;

revoke execute on function public.weekly_reflection_generations_remaining_today() from public;
grant  execute on function public.weekly_reflection_generations_remaining_today() to authenticated;

revoke execute on function public.record_location(double precision, double precision, double precision) from public;
grant  execute on function public.record_location(double precision, double precision, double precision) to authenticated;

revoke execute on function public.record_pdf_download() from public;
grant  execute on function public.record_pdf_download() to authenticated;

revoke execute on function public.report_content(text, uuid, text) from public;
grant  execute on function public.report_content(text, uuid, text) to authenticated;

revoke execute on function public.save_goal_reflection(text, jsonb, text) from public;
grant  execute on function public.save_goal_reflection(text, jsonb, text) to authenticated;

revoke execute on function public.seal_letter(text, text[], uuid) from public;
grant  execute on function public.seal_letter(text, text[], uuid) to authenticated;

-- Trigger-only — no client, anon or authenticated, ever calls this directly.
-- Postgres runs it automatically as the trigger's owner when auth.users gets
-- a new row; it needs no direct EXECUTE grant to do that.
revoke execute on function public.handle_new_user() from public;
