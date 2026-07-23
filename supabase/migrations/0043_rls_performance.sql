-- ============================================================================
-- Équilibre — RLS Performance Fixes (Migration 0043)
-- ----------------------------------------------------------------------------
-- Two Supabase linter PERFORMANCE findings, no access-control changes:
--
-- 1. auth_rls_initplan: policies calling auth.uid() (or similar) directly get
--    re-evaluated once PER ROW instead of once per query, since Postgres
--    can't prove the call is stable across rows on its own. Wrapping it as
--    (select auth.uid()) lets the planner evaluate it once up front (an
--    InitPlan) and reuse the result. Pure perf fix — every expression below
--    is logically identical to what it replaces.
--
-- 2. multiple_permissive_policies: checkins, child_locations, and
--    guardian_links each have two separate PERMISSIVE policies that both
--    apply to the same role+action (e.g. checkins_owner_all's implicit
--    SELECT and checkins_guardian_read both fire on every SELECT, and
--    Postgres OR's their results together at real cost). Merged each pair
--    into one policy per action. Access outcomes are unchanged:
--      - checkins/child_locations: a row is still visible if you own it OR
--        a sharing guardian relationship allows it; ownership still gates
--        writes.
--      - guardian_links: an UPDATE is still only allowed if you're the
--        child or the guardian on that link; which COLUMNS you can actually
--        change is still enforced independently by the
--        protect_guardian_link_columns trigger (0007/0009/0033), which
--        doesn't care which named policy let the row-level UPDATE through.
--
-- Every statement below is a single line on purpose (no wrapped multi-line
-- CREATE POLICY bodies) to rule out line-break related paste issues.
-- ============================================================================

drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select using (id = (select auth.uid()));

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists codes_owner_select on public.guardian_codes;
create policy codes_owner_select on public.guardian_codes for select using (guardian_id = (select auth.uid()));

drop policy if exists codes_owner_insert on public.guardian_codes;
create policy codes_owner_insert on public.guardian_codes for insert with check (guardian_id = (select auth.uid()) and exists (select 1 from public.profiles where id = (select auth.uid()) and account_type = 'adult'));

drop policy if exists codes_owner_update on public.guardian_codes;
create policy codes_owner_update on public.guardian_codes for update using (guardian_id = (select auth.uid())) with check (guardian_id = (select auth.uid()));

drop policy if exists codes_owner_delete on public.guardian_codes;
create policy codes_owner_delete on public.guardian_codes for delete using (guardian_id = (select auth.uid()));

drop policy if exists challenges_owner_select on public.challenges;
create policy challenges_owner_select on public.challenges for select using (user_id = (select auth.uid()));

drop policy if exists challenges_owner_delete on public.challenges;
create policy challenges_owner_delete on public.challenges for delete using (user_id = (select auth.uid()) and completed_at is null);

drop policy if exists wins_owner_all on public.wins;
create policy wins_owner_all on public.wins for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists journal_owner_all on public.journal_entries;
create policy journal_owner_all on public.journal_entries for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists values_owner_all on public.values_statements;
create policy values_owner_all on public.values_statements for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists letters_owner_read on public.future_letters;
create policy letters_owner_read on public.future_letters for select using (user_id = (select auth.uid()));

drop policy if exists letters_owner_delete on public.future_letters;
create policy letters_owner_delete on public.future_letters for delete using (user_id = (select auth.uid()));

drop policy if exists ledger_owner_read on public.xp_ledger;
create policy ledger_owner_read on public.xp_ledger for select using (user_id = (select auth.uid()));

drop policy if exists inventory_owner_read on public.inventory;
create policy inventory_owner_read on public.inventory for select using (user_id = (select auth.uid()));

drop policy if exists petals_ledger_owner_read on public.petals_ledger;
create policy petals_ledger_owner_read on public.petals_ledger for select using (user_id = (select auth.uid()));

drop policy if exists user_badges_owner_select on public.user_badges;
create policy user_badges_owner_select on public.user_badges for select using (user_id = (select auth.uid()));

drop policy if exists goal_reflections_owner_select on public.goal_reflections;
create policy goal_reflections_owner_select on public.goal_reflections for select using (user_id = (select auth.uid()));

drop policy if exists post_likes_owner_select on public.post_likes;
create policy post_likes_owner_select on public.post_likes for select using (user_id = (select auth.uid()));

drop policy if exists post_likes_owner_insert on public.post_likes;
create policy post_likes_owner_insert on public.post_likes for insert with check (user_id = (select auth.uid()));

drop policy if exists post_likes_owner_delete on public.post_likes;
create policy post_likes_owner_delete on public.post_likes for delete using (user_id = (select auth.uid()));

drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select using ((select auth.uid()) is not null);

drop policy if exists posts_write on public.posts;
create policy posts_write on public.posts for insert with check (author_id = (select auth.uid()) and not public.is_banned());

drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete using (author_id = (select auth.uid()));

drop policy if exists replies_read on public.replies;
create policy replies_read on public.replies for select using ((select auth.uid()) is not null);

drop policy if exists replies_write on public.replies;
create policy replies_write on public.replies for insert with check (author_id = (select auth.uid()) and not public.is_banned());

drop policy if exists replies_delete on public.replies;
create policy replies_delete on public.replies for delete using (author_id = (select auth.uid()));

drop policy if exists checkins_owner_all on public.checkins;
drop policy if exists checkins_guardian_read on public.checkins;
create policy checkins_owner_insert on public.checkins for insert with check (user_id = (select auth.uid()));
create policy checkins_owner_update on public.checkins for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy checkins_owner_delete on public.checkins for delete using (user_id = (select auth.uid()));
create policy checkins_select on public.checkins for select using (user_id = (select auth.uid()) or public.is_sharing_guardian(user_id, 'checkins'));

drop policy if exists loc_owner_read on public.child_locations;
drop policy if exists loc_guardian_read on public.child_locations;
create policy loc_select on public.child_locations for select using (user_id = (select auth.uid()) or public.is_sharing_guardian(user_id, 'location'));

drop policy if exists links_child_consent on public.guardian_links;
drop policy if exists links_guardian_settings on public.guardian_links;
create policy links_update on public.guardian_links for update using (child_id = (select auth.uid()) or guardian_id = (select auth.uid())) with check (child_id = (select auth.uid()) or guardian_id = (select auth.uid()));

drop policy if exists links_visible on public.guardian_links;
create policy links_visible on public.guardian_links for select using (guardian_id = (select auth.uid()) or child_id = (select auth.uid()));

drop policy if exists links_child_or_guardian_delete on public.guardian_links;
create policy links_child_or_guardian_delete on public.guardian_links for delete using (child_id = (select auth.uid()) or guardian_id = (select auth.uid()));
