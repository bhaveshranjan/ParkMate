-- Hosted Supabase only, after migration 010. Use the existing server-only API role.
-- Run once as a migration. The Nest service checks booking participants on every visit.
REVOKE ALL ON public.parking_visits, public.parking_cases, public.parking_messages
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.parking_visits, public.parking_cases TO parkmate_api;
GRANT SELECT, INSERT ON public.parking_messages TO parkmate_api;
CREATE POLICY parkmate_backend ON public.parking_visits TO parkmate_api USING (true) WITH CHECK (true);
CREATE POLICY parkmate_backend ON public.parking_cases TO parkmate_api USING (true) WITH CHECK (true);
CREATE POLICY parkmate_backend ON public.parking_messages TO parkmate_api USING (true) WITH CHECK (true);
