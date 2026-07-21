-- ============================================================================
-- Équilibre — Fix anon Default-Privilege Leak (Migration 0042)
-- ----------------------------------------------------------------------------
-- 0041's `revoke ... from public` didn't actually strip anon's access on the
-- 12 functions added in migrations 0031-0038. Root cause, confirmed via
-- pg_default_acl: this project has an ALTER DEFAULT PRIVILEGES rule (set up
-- before those migrations ran, whether by the Supabase platform bootstrap or
-- an earlier session) that grants EXECUTE on every NEW function directly to
-- anon and authenticated the moment it's created — not via the PUBLIC
-- pseudo-role. `revoke ... from public` only removes what PUBLIC itself
-- holds, so it was a no-op here; anon's grant was direct all along.
--
-- Functions created BEFORE that default-privilege rule existed (everything
-- 0026 locked down) only ever had the plain PUBLIC-inherited default, which
-- is why the exact same `revoke ... from public` pattern worked for those.
--
-- Two fixes:
--   1. Explicitly revoke EXECUTE from anon (and from authenticated too, for
--      the one trigger-only function) on the 12 functions 0041 missed.
--   2. Remove the default-privilege rule itself for future functions created
--      by `postgres` — otherwise every function this app adds from now on
--      silently reopens this exact gap again. authenticated's default stays;
--      this app's whole model is "signed-in by default," so that default is
--      actually correct — anon's is not.
-- ============================================================================

revoke execute on function public.journal_prompt_generations_remaining_today() from anon;
revoke execute on function public.log_journal_prompt_generation() from anon;
revoke execute on function public.log_verification_question_generation() from anon;
revoke execute on function public.log_weekly_reflection_generation() from anon;
revoke execute on function public.verification_question_generations_remaining_today() from anon;
revoke execute on function public.weekly_reflection_generations_remaining_today() from anon;
revoke execute on function public.record_location(double precision, double precision, double precision) from anon;
revoke execute on function public.record_pdf_download() from anon;
revoke execute on function public.report_content(text, uuid, text) from anon;
revoke execute on function public.save_goal_reflection(text, jsonb, text) from anon;
revoke execute on function public.seal_letter(text, text[], uuid) from anon;

-- Trigger-only — strip both client roles' direct default grants, not just
-- PUBLIC's. No client should ever be able to call this as an RPC.
revoke execute on function public.handle_new_user() from anon;
revoke execute on function public.handle_new_user() from authenticated;

-- Stop this from recurring: new functions created by `postgres` (the role
-- our migrations run as) no longer auto-grant EXECUTE to anon. authenticated
-- keeps its default — every future SECURITY DEFINER function this app adds
-- still needs its own explicit lockdown if it's meant to be Bucket-C
-- internal-only, same as always; this only closes the anon-specific leak.
alter default privileges for role postgres in schema public revoke execute on functions from anon;
