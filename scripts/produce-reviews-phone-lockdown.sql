-- Buyers' phone numbers on product reviews are private (2026-12-30).
--
-- "produce_reviews public read" lets anyone read APPROVED reviews. RLS filters
-- rows, never columns, and this table still had the default grant on every
-- column, so the public key that ships in the website could also read
-- reviewer_phone (and which account and order a review came from). The screens
-- never showed it, but the database gave it to anyone who asked.
--
-- `reviews` got the same treatment earlier (anon-lockdown-orders-reviews.sql).
-- No code change is needed: the farmer page asks only for the columns below,
-- and every other read or write goes through the server (service role).
-- Safe to run twice.

BEGIN;
REVOKE ALL ON public.produce_reviews FROM anon, authenticated;
GRANT SELECT (id, produce_listing_id, farmer_id, reviewer_name, star_rating, review_text, approved, created_at)
  ON public.produce_reviews TO anon, authenticated;
COMMIT;

-- Check: phone_public must be false, review_public must be true.
SELECT
  has_column_privilege('anon', 'public.produce_reviews', 'reviewer_phone', 'SELECT') AS phone_public,
  has_column_privilege('anon', 'public.produce_reviews', 'review_text', 'SELECT')    AS review_public;
