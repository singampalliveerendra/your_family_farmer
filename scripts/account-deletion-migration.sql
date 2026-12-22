-- ================================================================
-- YFF: Delete my account (Google Play requirement) — 2026-12-22
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- Safe to run twice.
-- STATUS: see CHECK-prod-migrations.sql (#44), not this line.
-- ================================================================
--
-- Google Play needs every app that lets people make an account to let them
-- delete it, in the app AND from a web page. The decisions (2026-12-22):
--   * a BUYER deletes their own account at once (blocked only while an order
--     is still open);
--   * a FARMER, AGGREGATOR or RIDER sends a request; a moderator finishes it
--     from /moderator/deletions after their open work is closed;
--   * anyone who cannot log in sends the same request from /delete-account;
--   * past ORDERS are kept for the farmer's records and refunds, with the
--     person's name, phone, email and address wiped.
--
-- The three functions below do the wiping in ONE transaction each, so a
-- half-deleted account cannot happen. They are service-role only: the API
-- routes check who is asking and whether open orders block it, then call them.
--
-- The audit_log trigger records a snapshot of every row it sees change, so the
-- functions also delete the audit rows that would still hold the person's
-- phone or name. Without that, "deleted" would only mean "moved to the log".
--
-- Safe before or after the code deploys: the code calls these by name and
-- shows "not set up yet" when they are missing.

-- 1. The requests (from the app, from the web form, and finished ones as proof).
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role        text NOT NULL CHECK (role IN ('buyer', 'farmer', 'aggregator', 'rider')),
  -- The account it is about, when known. A web request is matched by phone on
  -- the server; the requester is never told whether an account was found.
  account_id  uuid,
  phone       varchar(15) NOT NULL,
  name        text,
  reason      text,
  source      text NOT NULL CHECK (source IN ('app', 'web')),
  -- Which moderator zone sees it. NULL (buyers, unmatched web requests) =
  -- every moderator sees it.
  region_slug text,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'rejected')),
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  handled_at  timestamptz,
  handled_by  uuid
);

CREATE INDEX IF NOT EXISTS account_deletion_requests_status_idx
  ON public.account_deletion_requests (status, created_at DESC);

-- One open request per account: pressing the button twice does not queue two.
CREATE UNIQUE INDEX IF NOT EXISTS account_deletion_requests_one_pending
  ON public.account_deletion_requests (role, account_id)
  WHERE status = 'pending' AND account_id IS NOT NULL;

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletion_requests FROM anon, authenticated;


-- 2. Is this phone still used by another account? Then the per-phone rows
--    (default dashboard, WhatsApp message log, OTPs) belong to that account too
--    and must stay. One phone may hold a buyer AND a farmer account.
CREATE OR REPLACE FUNCTION public.phone_has_other_account(p_phone text, p_except_table text, p_except_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM consumers_auth WHERE phone = p_phone AND NOT (p_except_table = 'consumers_auth' AND id = p_except_id))
      OR EXISTS (SELECT 1 FROM farmers        WHERE phone = p_phone AND NOT (p_except_table = 'farmers'        AND id = p_except_id))
      OR EXISTS (SELECT 1 FROM delivery_boys  WHERE phone = p_phone AND NOT (p_except_table = 'delivery_boys'  AND id = p_except_id))
      OR EXISTS (SELECT 1 FROM moderators     WHERE phone = p_phone);
$$;

CREATE OR REPLACE FUNCTION public.forget_phone_rows(p_phone text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_phone IS NULL OR p_phone = '' THEN RETURN; END IF;
  DELETE FROM dashboard_preferences WHERE phone = p_phone;
  DELETE FROM notifications         WHERE phone = p_phone;
  DELETE FROM otp_sessions          WHERE phone = p_phone;
  DELETE FROM farmer_otps           WHERE phone = p_phone;
END;
$$;


-- 3. Buyer: delete the account, keep the orders without the person in them.
CREATE OR REPLACE FUNCTION public.delete_buyer_account(p_consumer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone   text;
  v_orders  int;
  v_ids     uuid[];
  v_more    uuid[];
BEGIN
  SELECT phone INTO v_phone FROM consumers_auth WHERE id = p_consumer_id FOR UPDATE;
  IF v_phone IS NULL THEN
    RETURN jsonb_build_object('deleted', false);
  END IF;

  -- Orders: their own, plus guest orders placed with the same phone (a guest
  -- checkout carries no consumer_id). Wholesale buys belong to an aggregator.
  UPDATE orders
     SET buyer_name = 'Deleted user', buyer_phone = NULL, buyer_email = NULL,
         delivery_address = NULL, delivery_landmark = NULL, delivery_alt_phone = NULL,
         consumer_id = NULL
   WHERE consumer_id = p_consumer_id
      OR (consumer_id IS NULL AND buyer_aggregator_id IS NULL AND buyer_phone = v_phone);
  GET DIAGNOSTICS v_orders = ROW_COUNT;

  -- Ratings stay (they are the farmer's score), without the name or phone.
  UPDATE produce_reviews
     SET reviewer_name = 'Deleted user', reviewer_phone = NULL, consumer_id = NULL
   WHERE consumer_id = p_consumer_id OR reviewer_phone = v_phone;

  WITH u AS (
    UPDATE reviews SET reviewer_name = 'Deleted user', reviewer_phone = NULL, reviewer_location = NULL
     WHERE reviewer_phone = v_phone RETURNING id
  ) SELECT coalesce(array_agg(id), '{}') INTO v_ids FROM u;

  -- Complaints stay for the order's record, without who raised them.
  WITH u AS (
    UPDATE escalations SET raised_by = 'Deleted user', raised_by_phone = NULL, raised_by_id = NULL
     WHERE raised_by_role = 'consumer' AND (raised_by_id = p_consumer_id OR raised_by_phone = v_phone)
     RETURNING id
  ) SELECT v_ids || coalesce(array_agg(id), '{}') INTO v_ids FROM u;

  WITH d AS (
    DELETE FROM demand_intents WHERE consumer_id = p_consumer_id OR requester_phone = v_phone RETURNING id
  ) SELECT coalesce(array_agg(id), '{}') INTO v_more FROM d;
  v_ids := v_ids || v_more;

  DELETE FROM farmer_follows  WHERE consumer_id = p_consumer_id;
  DELETE FROM notify_requests WHERE requester_phone = v_phone;

  IF NOT phone_has_other_account(v_phone, 'consumers_auth', p_consumer_id) THEN
    PERFORM forget_phone_rows(v_phone);
  END IF;

  DELETE FROM consumers_auth WHERE id = p_consumer_id;

  IF to_regclass('public.audit_log') IS NOT NULL THEN
    DELETE FROM audit_log
     WHERE record_id = p_consumer_id
        OR (record_id = ANY (v_ids) AND table_name IN ('reviews', 'escalations', 'demand_intents'));
  END IF;

  RETURN jsonb_build_object('deleted', true, 'orders_anonymised', v_orders);
END;
$$;


-- 4. Farmer / aggregator: the row stays (orders point at it) but nothing in it
--    is the person any more. Listings are taken down, the farm page stops
--    resolving, login stops working. The slug '~deleted-…' is the marker the
--    code checks (src/lib/accountDeletion.ts): a real slug is only ever
--    [a-z0-9-], so no living account can carry it.
CREATE OR REPLACE FUNCTION public.close_seller_account(p_farmer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone text;
  v_found boolean;
BEGIN
  SELECT true, phone INTO v_found, v_phone FROM farmers WHERE id = p_farmer_id FOR UPDATE;
  IF v_found IS NULL THEN
    RETURN jsonb_build_object('closed', false);
  END IF;

  UPDATE produce_listings SET status = 'suspended' WHERE farmer_id = p_farmer_id;
  UPDATE harvests SET paused = true WHERE farmer_id = p_farmer_id;

  -- Their copies on orders: the farm's pickup phone and place.
  UPDATE orders SET pickup_phone = NULL, pickup_location_phone = NULL, pickup_location = NULL
   WHERE farmer_id = p_farmer_id;
  -- An aggregator's own wholesale buys.
  UPDATE orders
     SET buyer_name = 'Deleted user', buyer_phone = NULL, buyer_email = NULL,
         delivery_address = NULL, delivery_landmark = NULL, delivery_alt_phone = NULL
   WHERE buyer_aggregator_id = p_farmer_id;

  -- The growers an aggregator buys from are other people: drop their contact.
  UPDATE source_farmers SET phone = NULL, address = NULL WHERE aggregator_id = p_farmer_id;

  UPDATE escalations SET raised_by = 'Deleted user', raised_by_phone = NULL
   WHERE raised_by_role = 'farmer' AND raised_by_id = p_farmer_id;

  DELETE FROM payout_accounts WHERE owner_id = p_farmer_id;
  DELETE FROM media           WHERE farmer_id = p_farmer_id;
  DELETE FROM farmer_follows  WHERE farmer_id = p_farmer_id;
  DELETE FROM notify_requests WHERE farmer_id = p_farmer_id;
  DELETE FROM wa_clicks       WHERE farmer_id = p_farmer_id;

  UPDATE farmers SET
    slug = '~deleted-' || left(p_farmer_id::text, 8),
    name = 'Deleted user',
    phone = NULL, password_hash = NULL, activation_code = NULL, active = false,
    village = NULL, farm_address = NULL, lat = NULL, lng = NULL, location_name = NULL,
    story_quote = NULL, how_we_aggregate = NULL, contact_person = NULL, translations = NULL,
    photo_url = NULL, cover_photo_url = NULL, pesticide_cert_url = NULL,
    business_cert_url = NULL, organic_certificate_url = NULL,
    upi_id = NULL, upi_qr_code_url = NULL, bank_account_number = NULL, bank_ifsc = NULL,
    facebook_url = NULL, instagram_url = NULL, youtube_url = NULL, other_links = '[]'::jsonb,
    pickup_locations = '{}'::text[], pickup_location_phones = '{}'::jsonb, pickup_slots = NULL,
    import_mapping = NULL
  WHERE id = p_farmer_id;

  IF v_phone IS NOT NULL AND NOT phone_has_other_account(v_phone, 'farmers', p_farmer_id) THEN
    PERFORM forget_phone_rows(v_phone);
  END IF;

  IF to_regclass('public.audit_log') IS NOT NULL THEN
    DELETE FROM audit_log WHERE table_name = 'farmers' AND record_id = p_farmer_id;
  END IF;

  RETURN jsonb_build_object('closed', true);
END;
$$;


-- 5. Rider: the row can go — orders.delivery_boy_id is ON DELETE SET NULL, so
--    the deliveries stay on record without the rider. The ID-proof photo is
--    removed from storage by the API route (SQL cannot reach storage files).
CREATE OR REPLACE FUNCTION public.delete_rider_account(p_rider_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone text;
BEGIN
  SELECT phone INTO v_phone FROM delivery_boys WHERE id = p_rider_id FOR UPDATE;
  IF v_phone IS NULL THEN
    RETURN jsonb_build_object('deleted', false);
  END IF;

  UPDATE escalations SET raised_by = 'Deleted user', raised_by_phone = NULL, raised_by_id = NULL
   WHERE raised_by_role = 'rider' AND raised_by_id = p_rider_id;

  DELETE FROM delivery_boys WHERE id = p_rider_id;

  IF NOT phone_has_other_account(v_phone, 'delivery_boys', p_rider_id) THEN
    PERFORM forget_phone_rows(v_phone);
  END IF;

  RETURN jsonb_build_object('deleted', true);
END;
$$;

REVOKE ALL ON FUNCTION public.phone_has_other_account(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.forget_phone_rows(text)                   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_buyer_account(uuid)                FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.close_seller_account(uuid)                FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_rider_account(uuid)                FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_buyer_account(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_seller_account(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_rider_account(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
