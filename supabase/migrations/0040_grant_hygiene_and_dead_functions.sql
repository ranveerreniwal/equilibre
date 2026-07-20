-- ============================================================================
-- Équilibre — Grant Hygiene + Remove Dangerous Dead Functions (Migration 0040)
-- ----------------------------------------------------------------------------
-- Two small, low-risk MEDIUM cleanups found during the audit:
--
-- 1. verification_question_generations_remaining_today(),
--    log_verification_question_generation(), and save_goal_reflection()
--    (all 0031) never got the `revoke execute ... from public` step every
--    sibling function since 0026 uses — Postgres grants EXECUTE to PUBLIC by
--    default on function creation, and `grant ... to authenticated` is
--    additive, not a narrowing. Not currently exploitable (the two
--    INSERT-performing ones fail on NOT NULL when auth.uid() is null for
--    anon), but it's a real deviation from this schema's own hardening
--    pattern.
--
-- 2. purchase_item(text, int) / purchase_item_petals(text, int) — the
--    pre-0026 versions that trust a client-supplied p_cost internally —
--    were revoked from PUBLIC in 0026 and never re-granted, so they're
--    currently unreachable by any client role. They're also dead code: only
--    the catalog wrappers (purchase_item_petals_catalog) are ever called.
--    Dropping them removes the landmine outright rather than leaving it
--    "safe only because nobody re-grants it" — a future migration adding a
--    grant "for compatibility" could otherwise reintroduce a real
--    arbitrary-price purchase bug.
-- ============================================================================

revoke execute on function public.verification_question_generations_remaining_today() from public;
grant execute on function public.verification_question_generations_remaining_today() to authenticated;

revoke execute on function public.log_verification_question_generation() from public;
grant execute on function public.log_verification_question_generation() to authenticated;

revoke execute on function public.save_goal_reflection(text, jsonb, text) from public;
grant execute on function public.save_goal_reflection(text, jsonb, text) to authenticated;

drop function if exists public.purchase_item(text, int);
drop function if exists public.purchase_item_petals(text, int);
