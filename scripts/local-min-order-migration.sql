-- ================================================================
-- YFF Minimum order for LOCAL home delivery (client 2026-12-17)
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- Needs scripts/delivery-settings-migration.sql and
-- scripts/cargo-min-order-migration.sql first.
-- Safe to run twice.
-- STATUS: see CHECK-prod-migrations.sql (#43), not this line.
-- ================================================================
--
-- The cargo minimum (#38) only covers far-away buyers. A farmer (or rider)
-- should not have to travel to deliver a ₹30 order nearby either, so the
-- farmer may now set an OPTIONAL minimum (₹) for home delivery:
--   farmers.local_min_order   NULL = no minimum (home delivery as before)
-- Pickup never has a minimum. The cart and the order route refuse home
-- delivery below it (the buyer can add more, or choose pickup). Like the
-- other delivery settings it is copied onto each local / both produce
-- (produce_listings.local_min_order) so the feed and cart read it from the
-- produce.
-- ================================================================

ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS local_min_order integer;
ALTER TABLE public.farmers DROP CONSTRAINT IF EXISTS farmers_local_min_order_check;
ALTER TABLE public.farmers ADD CONSTRAINT farmers_local_min_order_check
  CHECK (local_min_order IS NULL OR (local_min_order BETWEEN 1 AND 99999));

ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS local_min_order integer;
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_local_min_order_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_local_min_order_check
  CHECK (local_min_order IS NULL OR (local_min_order BETWEEN 1 AND 99999));

-- Same copy as cargo-min-order-migration.sql, plus local_min_order.
CREATE OR REPLACE FUNCTION public.produce_listings_delivery_from_profile()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE f record;
BEGIN
  IF NEW.courier_type IS NULL THEN
    NEW.cargo_min_order := NULL;
    NEW.local_min_order := NULL;
    RETURN NEW;
  END IF;
  SELECT cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km, cargo_min_order, local_min_order
    INTO f FROM public.farmers WHERE id = NEW.farmer_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  IF NEW.courier_type IN ('cargo', 'both') THEN
    IF jsonb_array_length(COALESCE(f.cargo_services, '[]'::jsonb)) = 0 THEN
      RAISE EXCEPTION 'CARGO_PROFILE_REQUIRED: add your cargo services in your profile first.' USING ERRCODE = 'P0001';
    END IF;
    NEW.cargo_services := f.cargo_services;
    NEW.delivery_paid_by := COALESCE(f.cargo_paid_by, 'buyer');
    NEW.cargo_min_order := f.cargo_min_order;
    NEW.retail_reach := 'transport';
    NEW.retail_transport_rates := '{"AP": 0, "TG": 0}'::jsonb;
  ELSE
    NEW.cargo_services := '[]'::jsonb;
    NEW.delivery_paid_by := COALESCE(f.local_paid_by, 'farmer');
    NEW.cargo_min_order := NULL;
    NEW.retail_reach := 'local';
    NEW.retail_transport_rates := '{}'::jsonb;
  END IF;

  IF NEW.courier_type IN ('local', 'both') THEN
    NEW.delivery_charge := CASE WHEN f.local_paid_by = 'buyer' THEN COALESCE(f.local_delivery_charge, 0) ELSE 0 END;
    NEW.delivery_radius_km := f.local_radius_km;
    NEW.local_min_order := f.local_min_order;
  ELSE
    -- Nothing for cargo is paid online: ToPay, or the farmer pays it.
    NEW.delivery_charge := 0;
    NEW.delivery_radius_km := NULL;
    NEW.local_min_order := NULL;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.produce_listings_delivery_from_profile() FROM PUBLIC, anon, authenticated;

-- Profile changed (now also the home-delivery minimum) → re-copy onto every delivered produce.
DROP TRIGGER IF EXISTS farmers_delivery_settings_sync ON public.farmers;
CREATE TRIGGER farmers_delivery_settings_sync
  AFTER UPDATE OF cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km, cargo_min_order, local_min_order
  ON public.farmers
  FOR EACH ROW
  WHEN (OLD.cargo_services IS DISTINCT FROM NEW.cargo_services
     OR OLD.cargo_paid_by IS DISTINCT FROM NEW.cargo_paid_by
     OR OLD.local_paid_by IS DISTINCT FROM NEW.local_paid_by
     OR OLD.local_delivery_charge IS DISTINCT FROM NEW.local_delivery_charge
     OR OLD.local_radius_km IS DISTINCT FROM NEW.local_radius_km
     OR OLD.cargo_min_order IS DISTINCT FROM NEW.cargo_min_order
     OR OLD.local_min_order IS DISTINCT FROM NEW.local_min_order)
  EXECUTE FUNCTION public.farmers_delivery_settings_sync();
