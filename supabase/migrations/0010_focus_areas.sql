-- ============================================================================
-- Équilibre — Focus Areas (Migration 0010)
-- ----------------------------------------------------------------------------
-- ORIGINAL.html's onboarding step 2 ("Lifestyle check-in") lets a new user
-- pick which of the five focus areas they want support with, and that
-- selection pervasively filters the rest of the app (Home tiles, challenge
-- pool, badge visibility). NULL means "hasn't finished onboarding yet" —
-- that's how the client decides whether to route to /onboarding vs /tabs.
-- ============================================================================

alter table public.profiles
  add column if not exists focus_areas text[];
