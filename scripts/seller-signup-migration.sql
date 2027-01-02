-- ================================================================
-- YFF Seller registration in four slides (owner, 2027-01-02)
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- Needs scripts/delivery-settings-migration.sql (#37) first.
-- Safe to run twice.
-- STATUS: see CHECK-prod-migrations.sql (#47), not this line.
-- ================================================================
--
--   farmers.delivery_days  the weekdays the seller delivers on, 0 = Sunday …
--                          6 = Saturday. NULL = not told yet (every seller who
--                          joined before this).
--   farmers.signup_step    the must-fill registration slide a new seller still
--                          has to fill ('place' | 'delivery'), so they can stop
--                          half way and continue from any phone.
--                          NULL = finished (every existing account).
--   farmers.farm_size_range  "1 to 5 acres" tapped instead of typed. The exact
--                          farm_size_acres, when a farmer typed it, wins.
--   farmers.org_type       aggregators: individual, company, FPO or group.
--   farmers.business_proof_type / _no   aggregators: which registration, and its
--                          number. The photo stays in business_cert_url.
--
-- Only farm_size_range is for buyers (the farmer's page). The others are not
-- granted to the public key: the server alone reads them.
-- A farmer who makes food or crafts and does not farm has method NULL.
-- ================================================================

ALTER TABLE public.farmers
  ADD COLUMN IF NOT EXISTS delivery_days smallint[],
  ADD COLUMN IF NOT EXISTS signup_step text,
  ADD COLUMN IF NOT EXISTS farm_size_range text,
  ADD COLUMN IF NOT EXISTS org_type text,
  ADD COLUMN IF NOT EXISTS business_proof_type text,
  ADD COLUMN IF NOT EXISTS business_proof_no text;

ALTER TABLE public.farmers DROP CONSTRAINT IF EXISTS farmers_delivery_days_check;
ALTER TABLE public.farmers ADD CONSTRAINT farmers_delivery_days_check CHECK (
  delivery_days IS NULL
  OR (cardinality(delivery_days) BETWEEN 1 AND 7 AND delivery_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[])
);

ALTER TABLE public.farmers DROP CONSTRAINT IF EXISTS farmers_signup_step_check;
ALTER TABLE public.farmers ADD CONSTRAINT farmers_signup_step_check
  CHECK (signup_step IS NULL OR signup_step IN ('place', 'delivery'));

ALTER TABLE public.farmers DROP CONSTRAINT IF EXISTS farmers_signup_choices_check;
ALTER TABLE public.farmers ADD CONSTRAINT farmers_signup_choices_check CHECK (
  (farm_size_range IS NULL OR farm_size_range IN ('under_1', '1_to_5', '5_to_10', 'above_10'))
  AND (org_type IS NULL OR org_type IN ('individual', 'company', 'fpo', 'group'))
  AND (business_proof_type IS NULL OR business_proof_type IN ('udyam', 'gst', 'fssai', 'fpo'))
  AND (business_proof_no IS NULL OR char_length(business_proof_no) <= 40)
);

GRANT SELECT (farm_size_range) ON public.farmers TO anon, authenticated;

-- A closed account keeps none of it. On the row itself, so every way of
-- closing an account is covered (close_seller_account sets the ~deleted- link).
CREATE OR REPLACE FUNCTION public.farmers_forget_signup() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.business_proof_type := NULL;
  NEW.business_proof_no := NULL;
  NEW.org_type := NULL;
  NEW.farm_size_range := NULL;
  NEW.delivery_days := NULL;
  NEW.signup_step := NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS farmers_forget_signup ON public.farmers;
CREATE TRIGGER farmers_forget_signup BEFORE UPDATE ON public.farmers
  FOR EACH ROW WHEN (NEW.slug LIKE '~deleted-%') EXECUTE FUNCTION public.farmers_forget_signup();

NOTIFY pgrst, 'reload schema';
