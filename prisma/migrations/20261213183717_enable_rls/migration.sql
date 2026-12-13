-- Block Supabase's auto-generated REST/GraphQL API (anon & authenticated roles)
-- from reading or writing these tables. No policies are added on purpose:
-- with RLS on and no policies, those roles get zero rows.
-- The NestJS backend connects as the table owner (postgres), which bypasses RLS.
--
-- Every new table must get the same line in its migration.

ALTER TABLE "schools" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
