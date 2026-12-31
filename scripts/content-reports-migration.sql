-- ================================================================
-- YFF: Terms of use + Report a product, seller or review (2026-12-31)
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- Safe to run twice. STATUS: see CHECK-prod-migrations.sql (#46).
-- ================================================================
-- Google Play (User Generated Content policy): people must accept the terms
-- before they post, and must be able to report content and sellers in the app.
--
-- Run it BEFORE the code goes out. If the code is first, nothing breaks: sign-up
-- still works, and Report answers "not set up yet".

BEGIN;

-- 1. When a buyer accepted the terms. Sellers already have
--    farmers.terms_accepted_at (aggregators accept it at sign-up).
ALTER TABLE public.consumers_auth ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

-- 2. The reports. No name, phone or account of the person who reported is
--    stored, so there is nothing of theirs to remove later. What was reported
--    is looked up live by id, so a deleted person's name is not kept here either.
CREATE TABLE IF NOT EXISTS public.content_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('product', 'seller', 'farm_review', 'product_review')),
  target_id   uuid NOT NULL,
  -- The moderator zone of the seller it is about.
  region_slug text,
  reason      text NOT NULL CHECK (reason IN ('false_info', 'abusive', 'not_allowed', 'fake', 'other')),
  details     text CHECK (char_length(details) <= 500),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'hidden', 'kept')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  handled_at  timestamptz,
  handled_by  uuid
);
CREATE INDEX IF NOT EXISTS content_reports_zone_idx   ON public.content_reports (region_slug, status, created_at DESC);
CREATE INDEX IF NOT EXISTS content_reports_target_idx ON public.content_reports (target_type, target_id);

-- Only our server reads or writes it.
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_reports FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_reports TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Check: reports_ready and terms_ready must be true, public_can_read must be false.
SELECT
  to_regclass('public.content_reports') IS NOT NULL AS reports_ready,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
          AND table_name = 'consumers_auth' AND column_name = 'terms_accepted_at') AS terms_ready,
  has_table_privilege('anon', 'public.content_reports', 'SELECT') AS public_can_read;
