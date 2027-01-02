-- ============================================================
-- YourFamilyFarmer — STAGING schema
-- Generated from PRODUCTION (bzwczufnlqwlirtrccwr) on 2026-07-14.
--
-- Structure only: tables, keys, indexes, functions, triggers, RLS.
-- NO farmer/consumer/order data is copied.
--
-- HOW TO RUN:
--   1. Open the YFF-Staging project in Supabase.
--   2. SQL Editor -> New query.
--   3. Paste this whole file. Run.
--   4. Then run scripts/staging-seed.sql for test data.
--
-- Safe to run only on an EMPTY database. Do NOT run on production.
-- ============================================================

-- Production defaults use both gen_random_uuid() (pgcrypto) and uuid_generate_v4() (uuid-ossp)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Sequence used by set_order_code() to build YFF-YYYYMMDD-NNNN codes
CREATE SEQUENCE IF NOT EXISTS public.order_code_seq AS bigint START 1 INCREMENT 1 MINVALUE 1 NO CYCLE;


-- ===== TABLES =====

CREATE TABLE IF NOT EXISTS public."consumers_auth" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text,
  "phone" character varying(15) NOT NULL,
  "password_hash" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  "last_login_at" timestamp with time zone,
  "suspended" boolean DEFAULT false NOT NULL,
  "suspended_at" timestamp with time zone,
  "suspended_reason" text
);

CREATE TABLE IF NOT EXISTS public."delivery_agents" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" character varying(100) NOT NULL,
  "phone" character varying(15) NOT NULL,
  "aadhaar_hash" text,
  "vehicle_type" text,
  "delivery_area" text,
  "availability" text[],
  "zone" character varying(60),
  "active" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public."delivery_boys" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "phone" character varying(15) NOT NULL,
  "alt_phone" character varying(15),
  "password_hash" text NOT NULL,
  "vehicle_type" text,
  "vehicle_number" text,
  "id_proof_path" text,
  "service_areas" text,
  "status" text DEFAULT 'pending_approval'::text NOT NULL,
  "activation_code" text,
  "approved_at" timestamp with time zone,
  "activated_at" timestamp with time zone,
  "last_login_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "service_pincodes" text[],
  "zone" character varying(60),
  "approved_by" text,
  "rejected_at" timestamp with time zone,
  "rejection_reason" text
);

CREATE TABLE IF NOT EXISTS public."demand_intents" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "region_slug" character varying(60),
  "crop_name" character varying(100),
  "quantity_kg" numeric(8,2),
  "needed_by_date" date,
  "delivery_location" text,
  "requester_name" character varying(100),
  "requester_phone" character varying(15),
  "fulfilled" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  "consumer_id" uuid
);

CREATE TABLE IF NOT EXISTS public."escalations" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "order_id" uuid,
  "region_slug" character varying(60),
  "type" text DEFAULT 'other'::text NOT NULL,
  "description" text,
  "raised_by" text,
  "status" text DEFAULT 'open'::text NOT NULL,
  "resolution_notes" text,
  "resolved_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "raised_by_role" text,
  "raised_by_id" uuid,
  "raised_by_phone" text
);

CREATE TABLE IF NOT EXISTS public."farmer_follows" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "farmer_id" uuid NOT NULL,
  "consumer_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public."farmer_otps" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "phone" text NOT NULL,
  "otp" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public."farmers" (
  "id" uuid DEFAULT uuid_generate_v4() NOT NULL,
  "slug" character varying(60) NOT NULL,
  "name" character varying(100) NOT NULL,
  "village" character varying(100),
  "district" character varying(100),
  "state" character varying(100) DEFAULT 'Andhra Pradesh'::character varying,
  "phone" character varying(15),
  "method" character varying(20),
  "farm_size_acres" numeric(5,2),
  "farming_since_year" integer,
  "story_quote" text,
  "soil_organic_carbon" numeric(4,2),
  "soil_ph" numeric(3,1),
  "brix_reading" numeric(4,1),
  "water_source" character varying(100),
  "delivery_available" boolean DEFAULT false,
  "pickup_available" boolean DEFAULT true,
  "farm_visit_day" character varying(20),
  "rating_avg" numeric(3,2) DEFAULT 0,
  "rating_count" integer DEFAULT 0,
  "buyer_count" integer DEFAULT 0,
  "region_slug" character varying(60),
  "active" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  "pickup_locations" text[] DEFAULT '{}'::text[],
  "cover_photo_url" text,
  "photo_url" text,
  "pesticide_cert_url" text,
  "pickup_slots" jsonb,
  "password_hash" text,
  "lat" numeric(10,7),
  "lng" numeric(10,7),
  "location_name" text,
  "upi_id" text,
  "upi_qr_code_url" text,
  "cod_enabled" boolean DEFAULT false,
  "farm_address" text,
  "activation_code" text,
  "registered_by_moderator" uuid,
  "bank_account_number" text,
  "bank_ifsc" text
);

CREATE TABLE IF NOT EXISTS public."harvests" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "produce_listing_id" uuid NOT NULL,
  "farmer_id" uuid,
  "harvested_at" timestamp with time zone NOT NULL,
  "shelf_life_days" integer,
  "approx_quantity" numeric,
  "unit" text,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "stock_qty" numeric
);

CREATE TABLE IF NOT EXISTS public."media" (
  "id" uuid DEFAULT uuid_generate_v4() NOT NULL,
  "farmer_id" uuid,
  "type" character varying(10),
  "url" text,
  "caption" text,
  "language" character varying(20),
  "has_subtitles" boolean DEFAULT false,
  "sort_order" integer DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public."moderators" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" character varying(100),
  "phone" character varying(15) NOT NULL,
  "password_hash" text NOT NULL,
  "region_slug" character varying(60) NOT NULL,
  "active" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public."notify_requests" (
  "id" uuid DEFAULT uuid_generate_v4() NOT NULL,
  "farmer_id" uuid,
  "produce_name" character varying(100),
  "requester_name" character varying(100),
  "requester_phone" character varying(15),
  "created_at" timestamp with time zone DEFAULT now(),
  "notified_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public."order_events" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "order_id" uuid NOT NULL,
  "event_type" text NOT NULL,
  "from_status" text,
  "to_status" text,
  "actor_type" text DEFAULT 'system'::text NOT NULL,
  "actor_id" uuid,
  "note" text,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public."orders" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "consumer_id" uuid,
  "farmer_id" uuid,
  "produce_listing_id" uuid,
  "quantity" numeric(8,2),
  "unit" text,
  "total_price" numeric(10,2),
  "delivery_type" text DEFAULT 'pickup'::text,
  "pickup_confirmed_at" timestamp with time zone,
  "courier_tracking_number" character varying(100),
  "courier_receipt_url" text,
  "courier_service" character varying(60),
  "dispatched_at" timestamp with time zone,
  "status" text DEFAULT 'pending'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "produce_name" text,
  "buyer_name" text,
  "buyer_phone" text,
  "pickup_location" text,
  "payment_status" text DEFAULT 'pending'::text,
  "payment_method" text DEFAULT 'cod'::text,
  "payment_screenshot_url" text,
  "utr_number" text,
  "decline_reason" text,
  "payment_proof_path" text,
  "delivery_status" text,
  "delivery_address" text,
  "delivery_landmark" text,
  "delivery_pincode" text,
  "delivery_alt_phone" text,
  "delivery_boy_id" uuid,
  "handover_otp" text,
  "assigned_at" timestamp with time zone,
  "picked_up_at" timestamp with time zone,
  "out_for_delivery_at" timestamp with time zone,
  "delivered_at" timestamp with time zone,
  "delivery_fee" integer DEFAULT 0,
  "rider_payout" integer DEFAULT 0,
  "razorpay_order_id" text,
  "razorpay_payment_id" text,
  "cashfree_order_id" text,
  "cashfree_payment_id" text,
  "refund_status" text,
  "order_code" text,
  "refund_id" text,
  "refund_amount" integer,
  "refunded_at" timestamp with time zone,
  "idempotency_key" text,
  "fulfillment_date" timestamp with time zone,
  "payment_method_detail" text,
  "buyer_email" text,
  "paid_at" timestamp with time zone,
  "confirmed_at" timestamp with time zone,
  "collected_at" timestamp with time zone,
  "shipped_at" timestamp with time zone,
  "received_at" timestamp with time zone,
  "acknowledged_at" timestamp with time zone,
  "reschedule_reason" text,
  "rescheduled_at" timestamp with time zone,
  "delivery_city" text,
  "platform_fee" numeric DEFAULT 0 NOT NULL,
  "harvest_id" uuid,
  "cod_deposit" numeric,
  "cod_balance_due" numeric,
  "cod_deposit_paid_at" timestamp with time zone,
  "cash_collected_at" timestamp with time zone,
  "cash_collected_by" uuid,
  "deposit_forfeited_at" timestamp with time zone,
  "is_preorder" boolean DEFAULT false NOT NULL,
  "preorder_expected_date" date,
  "is_self_order" boolean DEFAULT false NOT NULL,
  "farmer_resolved_at" timestamp with time zone,
  "checkout_id" uuid
);

CREATE TABLE IF NOT EXISTS public."otp_sessions" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "phone" character varying(15) NOT NULL,
  "session_id" text NOT NULL,
  "purpose" text DEFAULT 'forgot_password'::text,
  "user_type" text,
  "reset_token" text,
  "reset_token_expires_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "expires_at" timestamp with time zone DEFAULT (now() + '00:10:00'::interval),
  "used" boolean DEFAULT false
);

CREATE TABLE IF NOT EXISTS public."platform_settings" (
  "id" integer DEFAULT 1 NOT NULL,
  "fee_percent" numeric DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "cod_deposit_percent" numeric DEFAULT 10 NOT NULL
);

CREATE TABLE IF NOT EXISTS public."price_guidelines" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "crop_name" character varying(100) NOT NULL,
  "region_slug" character varying(60) NOT NULL,
  "min_price" numeric(8,2),
  "max_price" numeric(8,2),
  "unit" character varying(20) DEFAULT 'kg'::character varying,
  "updated_by" uuid,
  "updated_at" timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public."produce_listings" (
  "id" uuid DEFAULT uuid_generate_v4() NOT NULL,
  "farmer_id" uuid,
  "name" character varying(100) NOT NULL,
  "variety" character varying(100),
  "method" character varying(20),
  "unit" character varying(20) DEFAULT 'kg'::character varying,
  "emoji" character varying(10),
  "price_tier_1_qty" integer,
  "price_tier_1_price" numeric(8,2),
  "price_tier_2_qty" integer,
  "price_tier_2_price" numeric(8,2),
  "price_tier_3_qty" integer,
  "price_tier_3_price" numeric(8,2),
  "stock_qty" integer,
  "available_from" date,
  "available_to" date,
  "brix" numeric(4,1),
  "pesticide_result" character varying(100),
  "shelf_life_days" integer,
  "storage_notes" text,
  "status" character varying(20) DEFAULT 'available'::character varying,
  "created_at" timestamp with time zone DEFAULT now(),
  "description" text,
  "image_url" text,
  "soil_organic_carbon" numeric(4,2),
  "harvest_date" timestamp with time zone,
  "availability_period" text,
  "rejection_reason" text,
  "delivery_mode" text DEFAULT 'pickup'::text NOT NULL,
  "delivery_charge" numeric,
  "delivery_radius_km" numeric,
  "rating_avg" numeric(2,1),
  "review_count" integer DEFAULT 0 NOT NULL,
  "soil_ph" numeric,
  "how_we_grow" text,
  "category" text,
  "image_urls" jsonb,
  "availability_from" date,
  "availability_to" date,
  "harvest_frequency" text,
  "harvest_frequency_count" integer
);

CREATE TABLE IF NOT EXISTS public."produce_reviews" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "order_id" uuid NOT NULL,
  "produce_listing_id" uuid NOT NULL,
  "farmer_id" uuid,
  "consumer_id" uuid,
  "reviewer_name" text NOT NULL,
  "reviewer_phone" text,
  "star_rating" integer NOT NULL,
  "review_text" text,
  "approved" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public."regions" (
  "slug" character varying(60) NOT NULL,
  "name" character varying(100) NOT NULL,
  "district" character varying(100),
  "state" character varying(100),
  "lat" numeric(9,6),
  "lng" numeric(9,6),
  "radius_km" integer DEFAULT 25,
  "active" boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS public."reviews" (
  "id" uuid DEFAULT uuid_generate_v4() NOT NULL,
  "farmer_id" uuid,
  "produce_listing_id" uuid,
  "reviewer_name" character varying(100),
  "reviewer_location" character varying(100),
  "star_rating" integer,
  "review_text" text,
  "produce_ordered" character varying(100),
  "created_at" timestamp with time zone DEFAULT now(),
  "approved" boolean DEFAULT false
);

CREATE TABLE IF NOT EXISTS public."wa_clicks" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "farmer_id" uuid NOT NULL,
  "clicked_at" timestamp with time zone DEFAULT now()
);

-- ===== CONSTRAINTS =====

ALTER TABLE public.consumers_auth ADD CONSTRAINT consumers_auth_pkey PRIMARY KEY (id);
ALTER TABLE public.consumers_auth ADD CONSTRAINT consumers_auth_phone_key UNIQUE (phone);
ALTER TABLE public.delivery_agents ADD CONSTRAINT delivery_agents_pkey PRIMARY KEY (id);
ALTER TABLE public.delivery_boys ADD CONSTRAINT delivery_boys_pkey PRIMARY KEY (id);
ALTER TABLE public.delivery_boys ADD CONSTRAINT delivery_boys_phone_key UNIQUE (phone);
ALTER TABLE public.demand_intents ADD CONSTRAINT demand_intents_pkey PRIMARY KEY (id);
ALTER TABLE public.escalations ADD CONSTRAINT escalations_pkey PRIMARY KEY (id);
ALTER TABLE public.farmer_follows ADD CONSTRAINT farmer_follows_pkey PRIMARY KEY (id);
ALTER TABLE public.farmer_follows ADD CONSTRAINT farmer_follows_farmer_id_consumer_id_key UNIQUE (farmer_id, consumer_id);
ALTER TABLE public.farmer_otps ADD CONSTRAINT farmer_otps_pkey PRIMARY KEY (id);
ALTER TABLE public.farmers ADD CONSTRAINT farmers_pkey PRIMARY KEY (id);
ALTER TABLE public.farmers ADD CONSTRAINT farmers_slug_key UNIQUE (slug);
ALTER TABLE public.farmers ADD CONSTRAINT farmers_method_check CHECK (((method)::text = ANY ((ARRAY['natural'::character varying, 'organic'::character varying, 'low_chemical'::character varying, 'chemical'::character varying])::text[])));
ALTER TABLE public.harvests ADD CONSTRAINT harvests_pkey PRIMARY KEY (id);
ALTER TABLE public.media ADD CONSTRAINT media_pkey PRIMARY KEY (id);
ALTER TABLE public.media ADD CONSTRAINT media_type_check CHECK (((type)::text = ANY ((ARRAY['photo'::character varying, 'video'::character varying])::text[])));
ALTER TABLE public.moderators ADD CONSTRAINT moderators_pkey PRIMARY KEY (id);
ALTER TABLE public.moderators ADD CONSTRAINT moderators_phone_key UNIQUE (phone);
ALTER TABLE public.notify_requests ADD CONSTRAINT notify_requests_pkey PRIMARY KEY (id);
ALTER TABLE public.order_events ADD CONSTRAINT order_events_pkey PRIMARY KEY (id);
ALTER TABLE public.orders ADD CONSTRAINT orders_pkey PRIMARY KEY (id);
ALTER TABLE public.otp_sessions ADD CONSTRAINT otp_sessions_pkey PRIMARY KEY (id);
ALTER TABLE public.platform_settings ADD CONSTRAINT platform_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.platform_settings ADD CONSTRAINT platform_settings_singleton CHECK ((id = 1));
ALTER TABLE public.price_guidelines ADD CONSTRAINT price_guidelines_pkey PRIMARY KEY (id);
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_pkey PRIMARY KEY (id);
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_status_check CHECK (((status)::text = ANY ((ARRAY['available'::character varying, 'coming_soon'::character varying, 'sold_out'::character varying, 'pending_review'::character varying, 'rejected'::character varying, 'suspended'::character varying, 'suspended_by_farmer'::character varying, 'paused'::character varying])::text[])));
ALTER TABLE public.produce_reviews ADD CONSTRAINT produce_reviews_pkey PRIMARY KEY (id);
ALTER TABLE public.produce_reviews ADD CONSTRAINT produce_reviews_star_rating_check CHECK (((star_rating >= 1) AND (star_rating <= 5)));
ALTER TABLE public.regions ADD CONSTRAINT regions_pkey PRIMARY KEY (slug);
ALTER TABLE public.reviews ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);
ALTER TABLE public.reviews ADD CONSTRAINT reviews_star_rating_check CHECK (((star_rating >= 1) AND (star_rating <= 5)));
ALTER TABLE public.wa_clicks ADD CONSTRAINT wa_clicks_pkey PRIMARY KEY (id);

-- Foreign keys (added after all tables exist, so creation order does not matter)
ALTER TABLE public.escalations ADD CONSTRAINT escalations_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL;
ALTER TABLE public.farmer_follows ADD CONSTRAINT farmer_follows_farmer_id_fkey FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE CASCADE;
ALTER TABLE public.farmers ADD CONSTRAINT farmers_region_slug_fkey FOREIGN KEY (region_slug) REFERENCES regions(slug);
ALTER TABLE public.farmers ADD CONSTRAINT farmers_registered_by_moderator_fkey FOREIGN KEY (registered_by_moderator) REFERENCES moderators(id);
ALTER TABLE public.harvests ADD CONSTRAINT harvests_produce_listing_id_fkey FOREIGN KEY (produce_listing_id) REFERENCES produce_listings(id) ON DELETE CASCADE;
ALTER TABLE public.media ADD CONSTRAINT media_farmer_id_fkey FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE CASCADE;
ALTER TABLE public.notify_requests ADD CONSTRAINT notify_requests_farmer_id_fkey FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE CASCADE;
ALTER TABLE public.order_events ADD CONSTRAINT order_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
ALTER TABLE public.orders ADD CONSTRAINT orders_delivery_boy_id_fkey FOREIGN KEY (delivery_boy_id) REFERENCES delivery_boys(id) ON DELETE SET NULL;
ALTER TABLE public.orders ADD CONSTRAINT orders_harvest_id_fkey FOREIGN KEY (harvest_id) REFERENCES harvests(id);
ALTER TABLE public.price_guidelines ADD CONSTRAINT price_guidelines_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES moderators(id) ON DELETE SET NULL;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_farmer_id_fkey FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE CASCADE;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_farmer_id_fkey FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE CASCADE;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_produce_listing_id_fkey FOREIGN KEY (produce_listing_id) REFERENCES produce_listings(id) ON DELETE SET NULL;
ALTER TABLE public.wa_clicks ADD CONSTRAINT wa_clicks_farmer_id_fkey FOREIGN KEY (farmer_id) REFERENCES farmers(id) ON DELETE CASCADE;

-- ===== INDEXES =====

CREATE INDEX idx_consumers_auth_phone ON public.consumers_auth USING btree (phone);
CREATE INDEX delivery_agents_zone_active_idx ON public.delivery_agents USING btree (zone, active);
CREATE UNIQUE INDEX delivery_agents_zone_phone_idx ON public.delivery_agents USING btree (zone, phone);
CREATE INDEX idx_delivery_boys_phone ON public.delivery_boys USING btree (phone);
CREATE INDEX idx_delivery_boys_service_pincodes ON public.delivery_boys USING gin (service_pincodes);
CREATE INDEX idx_delivery_boys_status ON public.delivery_boys USING btree (status);
CREATE INDEX idx_delivery_boys_zone_status ON public.delivery_boys USING btree (zone, status);
CREATE INDEX demand_intents_consumer_id_idx ON public.demand_intents USING btree (consumer_id);
CREATE INDEX escalations_created_idx ON public.escalations USING btree (created_at DESC);
CREATE INDEX escalations_raiser_idx ON public.escalations USING btree (raised_by_role, raised_by_id, created_at DESC);
CREATE INDEX escalations_zone_status_idx ON public.escalations USING btree (region_slug, status);
CREATE INDEX idx_farmer_follows_consumer ON public.farmer_follows USING btree (consumer_id);
CREATE INDEX idx_farmer_follows_farmer ON public.farmer_follows USING btree (farmer_id);
CREATE INDEX idx_farmer_otps_expires ON public.farmer_otps USING btree (expires_at);
CREATE INDEX idx_farmer_otps_phone ON public.farmer_otps USING btree (phone);
CREATE UNIQUE INDEX farmers_activation_code_key ON public.farmers USING btree (activation_code) WHERE (activation_code IS NOT NULL);
CREATE INDEX farmers_registered_by_moderator_idx ON public.farmers USING btree (registered_by_moderator);
CREATE INDEX idx_harvests_farmer ON public.harvests USING btree (farmer_id, harvested_at DESC);
CREATE INDEX idx_harvests_listing ON public.harvests USING btree (produce_listing_id, harvested_at DESC);
CREATE INDEX idx_harvests_recent ON public.harvests USING btree (harvested_at DESC);
CREATE INDEX idx_media_farmer_id ON public.media USING btree (farmer_id);
CREATE INDEX idx_media_type ON public.media USING btree (type);
CREATE INDEX idx_order_events_created_at ON public.order_events USING btree (created_at);
CREATE INDEX idx_order_events_order_id ON public.order_events USING btree (order_id);
CREATE INDEX idx_orders_cod_balance ON public.orders USING btree (payment_status) WHERE (payment_status = 'deposit_paid'::text);
CREATE INDEX idx_orders_consumer_id ON public.orders USING btree (consumer_id);
CREATE INDEX idx_orders_delivery_boy ON public.orders USING btree (delivery_boy_id);
CREATE INDEX idx_orders_delivery_status ON public.orders USING btree (delivery_status);
CREATE INDEX idx_orders_delivery_type ON public.orders USING btree (delivery_type);
CREATE INDEX idx_orders_harvest ON public.orders USING btree (harvest_id);
CREATE INDEX idx_orders_payment_method ON public.orders USING btree (payment_method);
CREATE INDEX idx_orders_payment_status ON public.orders USING btree (payment_status);
CREATE INDEX idx_orders_razorpay_order_id ON public.orders USING btree (razorpay_order_id);

CREATE INDEX idx_orders_cashfree_order_id ON public.orders USING btree (cashfree_order_id);
CREATE INDEX orders_idempotency_key_idx ON public.orders USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL);
CREATE UNIQUE INDEX orders_order_code_key ON public.orders USING btree (order_code);
CREATE INDEX idx_otp_sessions_phone ON public.otp_sessions USING btree (phone, created_at DESC);
CREATE INDEX idx_otp_sessions_reset_token ON public.otp_sessions USING btree (reset_token);
CREATE UNIQUE INDEX price_guidelines_crop_zone_idx ON public.price_guidelines USING btree (region_slug, lower((crop_name)::text));
CREATE INDEX idx_produce_reviews_listing ON public.produce_reviews USING btree (produce_listing_id, approved);
CREATE UNIQUE INDEX uq_produce_reviews_order ON public.produce_reviews USING btree (order_id);
CREATE INDEX idx_wa_clicks_farmer ON public.wa_clicks USING btree (farmer_id);

-- ===== COMMENTS =====

COMMENT ON TABLE public.delivery_boys IS 'Rider accounts. Service-role only; password scrypt-hashed; activation_code is one-time and cleared once consumed.';
COMMENT ON TABLE public.order_events IS 'Append-only audit trail of order changes. Written by the orders trigger; service-role only.';

-- ===== FUNCTIONS =====

CREATE OR REPLACE FUNCTION public.decrement_stock(p_listing_id uuid, p_qty numeric)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
DECLARE
  affected int;
  has_null_stock boolean;
BEGIN
  UPDATE produce_listings
  SET stock_qty = stock_qty - p_qty
  WHERE id = p_listing_id
    AND stock_qty IS NOT NULL
    AND stock_qty >= p_qty;

  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected > 0 THEN
    RETURN TRUE;
  END IF;

  -- No row updated. Either the listing is missing, stock_qty was too low,
  -- or stock_qty is NULL (unlimited). Treat NULL stock as success.
  SELECT (stock_qty IS NULL) INTO has_null_stock
  FROM produce_listings WHERE id = p_listing_id;

  RETURN COALESCE(has_null_stock, FALSE);
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_stock(p_listing_id uuid, p_qty numeric)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
BEGIN
  UPDATE produce_listings
  SET stock_qty = stock_qty + p_qty
  WHERE id = p_listing_id AND stock_qty IS NOT NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.decrement_harvest_stock(p_harvest_id uuid, p_qty numeric)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
DECLARE
  affected int;
  has_null_stock boolean;
BEGIN
  UPDATE harvests
  SET stock_qty = stock_qty - p_qty
  WHERE id = p_harvest_id
    AND stock_qty IS NOT NULL
    AND stock_qty >= p_qty;

  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected > 0 THEN
    RETURN TRUE;
  END IF;

  SELECT (stock_qty IS NULL) INTO has_null_stock
  FROM harvests WHERE id = p_harvest_id;

  RETURN COALESCE(has_null_stock, FALSE);
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_harvest_stock(p_harvest_id uuid, p_qty numeric)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
BEGIN
  UPDATE harvests
  SET stock_qty = stock_qty + p_qty
  WHERE id = p_harvest_id AND stock_qty IS NOT NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.farmer_buyer_count(p_farmer_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select count(distinct coalesce(consumer_id::text, buyer_phone))::int
  from public.orders
  where farmer_id = p_farmer_id;
$function$;

CREATE OR REPLACE FUNCTION public.set_order_code()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.order_code IS NULL THEN
    NEW.order_code := 'YFF-'
      || to_char((now() AT TIME ZONE 'Asia/Kolkata'), 'YYYYMMDD')
      || '-'
      || lpad(nextval('order_code_seq')::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_order_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor_type text;
  v_actor_id   uuid;
BEGIN
  v_actor_type := COALESCE(NULLIF(current_setting('app.actor_type', true), ''), 'system');
  BEGIN
    v_actor_id := NULLIF(current_setting('app.actor_id', true), '')::uuid;
  EXCEPTION WHEN others THEN
    v_actor_id := NULL;
  END;

  IF (TG_OP = 'INSERT') THEN
    INSERT INTO order_events (order_id, event_type, to_status, actor_type, actor_id, metadata)
    VALUES (
      NEW.id, 'order_placed', NEW.status,
      COALESCE(NULLIF(v_actor_type, 'system'), 'consumer'), v_actor_id,
      jsonb_build_object(
        'payment_method', NEW.payment_method,
        'delivery_type',  NEW.delivery_type,
        'total_price',    NEW.total_price
      )
    );
    RETURN NEW;
  END IF;

  IF (NEW.status IS DISTINCT FROM OLD.status) THEN
    INSERT INTO order_events (order_id, event_type, from_status, to_status, actor_type, actor_id, note)
    VALUES (NEW.id, 'status_change', OLD.status, NEW.status, v_actor_type, v_actor_id,
            CASE WHEN NEW.status = 'declined' THEN NEW.decline_reason END);
  END IF;

  IF (NEW.payment_status IS DISTINCT FROM OLD.payment_status) THEN
    INSERT INTO order_events (order_id, event_type, from_status, to_status, actor_type, actor_id)
    VALUES (NEW.id, 'payment_change', OLD.payment_status, NEW.payment_status, v_actor_type, v_actor_id);
  END IF;

  IF (NEW.delivery_status IS DISTINCT FROM OLD.delivery_status) THEN
    INSERT INTO order_events (order_id, event_type, from_status, to_status, actor_type, actor_id)
    VALUES (NEW.id, 'delivery_change', OLD.delivery_status, NEW.delivery_status, v_actor_type, v_actor_id);
  END IF;

  IF (NEW.refund_status IS DISTINCT FROM OLD.refund_status) THEN
    INSERT INTO order_events (order_id, event_type, from_status, to_status, actor_type, actor_id, metadata)
    VALUES (NEW.id, 'refund_change', OLD.refund_status, NEW.refund_status, v_actor_type, v_actor_id,
            jsonb_build_object('refund_amount', NEW.refund_amount, 'refund_id', NEW.refund_id));
  END IF;

  RETURN NEW;
END;
$function$;


-- ===== TRIGGERS =====
CREATE TRIGGER trg_set_order_code BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION set_order_code();
CREATE TRIGGER trg_order_events_insert AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION log_order_event();
CREATE TRIGGER trg_order_events_update AFTER UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION log_order_event();

-- ===== ROW LEVEL SECURITY =====
ALTER TABLE public.regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notify_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demand_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_clicks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumers_auth ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_boys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escalations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_guidelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.harvests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_follows ENABLE ROW LEVEL SECURITY;

-- ===== BROWSER (anon) ACCESS =====
-- `orders` has NO anon policy and NO anon grant on purpose: the browser does
-- not authenticate to Postgres, so RLS has no auth.uid() to scope rows by.
-- Every order read and write goes through an API route that verifies the
-- app's signed session cookie and queries with the service role. See
-- scripts/anon-lockdown-orders-reviews.sql for the full reasoning.
-- Do not "restore" a USING(true) policy here to make a screen work — move the
-- query behind a route instead.
--
-- `reviews` is readable by anon for APPROVED rows only, via column-level GRANT
-- (reviewer_phone is excluded as PII). Writes go through /api/reviews, which
-- enforces the rate limits a direct insert would skip.
CREATE POLICY "farmer_follows public read" ON public.farmer_follows FOR SELECT TO public USING (true);
-- NOTE: the farmers read policy is row-unrestricted, but the columns anon
-- can read are narrowed by the GRANTs further down. See
-- scripts/farmers-column-lockdown.sql for the reasoning.
--
-- No public INSERT/UPDATE/DELETE policy on farmers, produce_listings,
-- harvests, media or demand_intents since scripts/seller-writes-lockdown.sql
-- (2026-11-05): those writes go through login-checked server routes using the
-- service role. demand_intents has no public READ either (buyers' phones).
CREATE POLICY "Public read farmers" ON public.farmers FOR SELECT TO public USING (true);
CREATE POLICY "harvests public read" ON public.harvests FOR SELECT TO public USING (true);
CREATE POLICY "Public read media" ON public.media FOR SELECT TO public USING (true);
CREATE POLICY "Public insert notify" ON public.notify_requests FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "Public read platform settings" ON public.platform_settings FOR SELECT TO public USING (true);
CREATE POLICY "Public read produce" ON public.produce_listings FOR SELECT TO public USING (true);
CREATE POLICY "produce_reviews public read" ON public.produce_reviews FOR SELECT TO public USING ((approved = true));
CREATE POLICY "Public read regions" ON public.regions FOR SELECT TO public USING (true);
CREATE POLICY "Public read reviews" ON public.reviews FOR SELECT TO public USING ((approved = true));
CREATE POLICY "anon insert wa_clicks" ON public.wa_clicks FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "anyone can insert wa_clicks" ON public.wa_clicks FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "anyone can read wa_clicks" ON public.wa_clicks FOR SELECT TO public USING (true);


-- ============================================================================
-- Column-level grants (scripts/farmers-column-lockdown.sql)
--
-- RLS policies filter ROWS, never COLUMNS. `farmers` holds password_hash,
-- bank_account_number, bank_ifsc and activation_code alongside public profile
-- data, and the anon key is public by design (it ships in the JS bundle), so
-- the blanket table grants made those four columns world-readable and
-- world-writable. Column grants compose with RLS -- a query must satisfy both.
-- ============================================================================

REVOKE ALL ON public.farmers FROM anon, authenticated;

GRANT SELECT (
  id, slug, name, village, district, state, method,
  farm_size_acres, farming_since_year, story_quote, soil_organic_carbon,
  soil_ph, brix_reading, water_source, delivery_available,
  pickup_available, farm_visit_day, rating_avg, rating_count,
  buyer_count, region_slug, active, created_at, pickup_locations,
  cover_photo_url, photo_url, pesticide_cert_url, pickup_slots,
  location_name, cod_enabled,
  registered_by_moderator, facebook_url, instagram_url,
  youtube_url, account_type, contact_person,
  how_we_aggregate, business_cert_url, organic_certificate_url,
  terms_accepted_at, approval_status
) ON public.farmers TO anon, authenticated;
-- NOT granted since scripts/seller-writes-lockdown.sql (2026-11-05): phone,
-- farm_address, lat, lng, pickup_location_phones, upi_id, upi_qr_code_url
-- (FARMER_HIDDEN_COLUMNS in src/lib/farmerColumns.ts). And no UPDATE grant
-- at all — sellers edit their profile through /api/farmer/profile.



-- ============================================================================
-- Settings → Default dashboard (scripts/default-dashboard-migration.sql)
-- Service-role only: RLS on, no policies, no anon/authenticated grants.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.dashboard_preferences (
  phone text PRIMARY KEY CHECK (phone ~ '^[0-9]{10}$'),
  default_dashboard text NOT NULL CHECK (default_dashboard IN ('farmer', 'consumer')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.dashboard_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_preferences FROM anon, authenticated;


-- ============================================================================
-- Consumer saved delivery address (scripts/consumer-saved-address-migration.sql)
-- consumers_auth stays service-role only; read/written via /api/consumer/profile.
-- ============================================================================

ALTER TABLE public.consumers_auth
  ADD COLUMN IF NOT EXISTS address_line text,
  ADD COLUMN IF NOT EXISTS address_city text,
  ADD COLUMN IF NOT EXISTS address_landmark text,
  ADD COLUMN IF NOT EXISTS address_pincode text,
  ADD COLUMN IF NOT EXISTS address_alt_phone text,
  ADD COLUMN IF NOT EXISTS address_updated_at timestamptz;


-- ---- payments-view-migration.sql: payment views over orders ----
DROP VIEW IF EXISTS public.payment_status_summary;
DROP VIEW IF EXISTS public.payments;

CREATE VIEW public.payments
WITH (security_invoker = true) AS
SELECT
  o.id                                    AS order_id,
  o.order_code,
  COALESCE(o.checkout_id, o.id)           AS payment_ref,
  o.created_at,
  -- who was paid
  f.name                                  AS farmer_name,
  f.phone                                 AS farmer_phone,
  f.village                               AS farmer_village,
  f.account_type                          AS farmer_account_type,
  o.is_self_order,
  -- what and how much
  o.produce_name,
  o.quantity,
  o.unit,
  o.total_price                           AS produce_amount,
  -- who ordered it (kept next to the amount so the Table Editor shows both)
  o.buyer_name,
  o.buyer_phone,
  o.delivery_fee,
  o.platform_fee,
  COALESCE(o.total_price, 0) + COALESCE(o.delivery_fee, 0) + COALESCE(o.platform_fee, 0)
                                          AS buyer_paid,
  COALESCE(o.refund_amount, 0)            AS refund_amount,
  CASE WHEN o.payment_status IN ('paid', 'completed')
    THEN COALESCE(o.total_price, 0) + COALESCE(o.delivery_fee, 0) + COALESCE(o.platform_fee, 0)
         - COALESCE(o.refund_amount, 0)
    ELSE 0
  END                                     AS net_received,
  -- status
  o.payment_method,
  o.payment_method_detail,
  o.payment_status,
  o.payment_status IN ('paid', 'completed') AS is_successful,
  CASE
    WHEN o.payment_status NOT IN ('paid', 'completed', 'deposit_paid') THEN NULL
    WHEN COALESCE(o.cashfree_payment_id, o.razorpay_payment_id) IS NOT NULL THEN 'gateway'
    ELSE 'farmer'
  END                                     AS verified_by,
  o.paid_at,
  CASE
    WHEN o.cashfree_order_id IS NOT NULL THEN 'cashfree'
    WHEN o.razorpay_order_id IS NOT NULL THEN 'razorpay'
  END                                     AS gateway,
  COALESCE(o.cashfree_order_id, o.razorpay_order_id)     AS gateway_order_id,
  COALESCE(o.cashfree_payment_id, o.razorpay_payment_id) AS gateway_payment_id,
  o.utr_number,
  o.cod_deposit,
  o.cod_balance_due,
  o.cod_deposit_paid_at,
  o.cash_collected_at,
  o.refund_status,
  o.refunded_at,
  o.status                                AS order_status
FROM public.orders o
LEFT JOIN public.farmers f ON f.id = o.farmer_id;

CREATE VIEW public.payment_status_summary
WITH (security_invoker = true) AS
SELECT
  payment_status,
  COUNT(*)                    AS orders,
  COUNT(DISTINCT payment_ref) AS payments,
  SUM(buyer_paid)             AS buyer_paid,
  SUM(refund_amount)          AS refunded,
  SUM(net_received)           AS net_received
FROM public.payments
GROUP BY payment_status;

REVOKE ALL ON public.payments, public.payment_status_summary FROM anon, authenticated;


-- ============================================================================
-- Sale step (scripts/sale-step-migration.sql) — was missing from this file.
-- ============================================================================
ALTER TABLE public.produce_listings
  ADD COLUMN IF NOT EXISTS sale_step numeric(6,3);
ALTER TABLE public.produce_listings
  ALTER COLUMN stock_qty TYPE numeric(10,3),
  ALTER COLUMN price_tier_1_qty TYPE numeric(10,3),
  ALTER COLUMN price_tier_2_qty TYPE numeric(10,3),
  ALTER COLUMN price_tier_3_qty TYPE numeric(10,3);
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_sale_step_positive;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_sale_step_positive
  CHECK (sale_step IS NULL OR sale_step > 0);


-- ============================================================================
-- Wholesale (scripts/wholesale-migration.sql)
-- Retail / Wholesale / Both per produce; retail and wholesale share
-- harvests.stock_qty. orders.order_type marks each order.
-- ============================================================================
ALTER TABLE public.produce_listings
  ADD COLUMN IF NOT EXISTS sale_mode text NOT NULL DEFAULT 'retail',
  ADD COLUMN IF NOT EXISTS wholesale_price numeric(8,2),
  ADD COLUMN IF NOT EXISTS wholesale_min_qty numeric(10,3),
  ADD COLUMN IF NOT EXISTS wholesale_pack_size numeric(10,3),
  ADD COLUMN IF NOT EXISTS wholesale_transport_states text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_sale_mode_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_sale_mode_check
  CHECK (sale_mode IN ('retail', 'wholesale', 'both'));
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_wholesale_fields_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_wholesale_fields_check
  CHECK (sale_mode = 'retail' OR (COALESCE(wholesale_price, 0) > 0 AND COALESCE(wholesale_min_qty, 0) > 0));
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_wholesale_pack_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_wholesale_pack_check
  CHECK (wholesale_pack_size IS NULL OR wholesale_pack_size > 0);
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_wholesale_transport_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_wholesale_transport_check
  -- 'IN' = anywhere in India (scripts/all-india-transport-migration.sql, 2026-11-11).
  CHECK (wholesale_transport_states <@ ARRAY['AP', 'TG', 'IN']::text[]);
CREATE INDEX IF NOT EXISTS idx_produce_listings_wholesale
  ON public.produce_listings (sale_mode) WHERE sale_mode <> 'retail';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_type text NOT NULL DEFAULT 'retail';
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_order_type_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_order_type_check
  CHECK (order_type IN ('retail', 'wholesale'));

-- ── Aggregator subscriptions (scripts/subscription-migration.sql, 2026-11-04) ──
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text NOT NULL,
  name_en         text NOT NULL,
  name_te         text,
  duration_days   integer NOT NULL,
  actual_price    numeric(10,2) NOT NULL,
  offer_enabled   boolean NOT NULL DEFAULT false,
  offer_price     numeric(10,2),
  offer_ends_at   timestamptz,
  offer_label_en  text,
  offer_label_te  text,
  highlights_en   text,
  highlights_te   text,
  active          boolean NOT NULL DEFAULT true,
  sort_order      integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES public.moderators(id) ON DELETE SET NULL
);

ALTER TABLE public.subscription_plans DROP CONSTRAINT IF EXISTS subscription_plans_kind_check;
ALTER TABLE public.subscription_plans ADD CONSTRAINT subscription_plans_kind_check
  CHECK (kind IN ('buying', 'selling', 'combined'));
ALTER TABLE public.subscription_plans DROP CONSTRAINT IF EXISTS subscription_plans_name_check;
ALTER TABLE public.subscription_plans ADD CONSTRAINT subscription_plans_name_check
  CHECK (length(btrim(name_en)) BETWEEN 1 AND 60 AND (name_te IS NULL OR length(name_te) <= 60));
ALTER TABLE public.subscription_plans DROP CONSTRAINT IF EXISTS subscription_plans_duration_check;
ALTER TABLE public.subscription_plans ADD CONSTRAINT subscription_plans_duration_check
  CHECK (duration_days BETWEEN 1 AND 3650);
ALTER TABLE public.subscription_plans DROP CONSTRAINT IF EXISTS subscription_plans_price_check;
ALTER TABLE public.subscription_plans ADD CONSTRAINT subscription_plans_price_check
  CHECK (actual_price >= 0 AND actual_price <= 1000000);
-- An offer must be a real discount. COALESCE so a NULL offer price can never
-- slip through an enabled offer (a bare comparison passes on NULL).
ALTER TABLE public.subscription_plans DROP CONSTRAINT IF EXISTS subscription_plans_offer_check;
ALTER TABLE public.subscription_plans ADD CONSTRAINT subscription_plans_offer_check
  CHECK (
    (offer_price IS NULL OR (offer_price >= 0 AND offer_price < actual_price))
    AND (NOT offer_enabled OR COALESCE(offer_price, -1) >= 0)
  );

CREATE INDEX IF NOT EXISTS subscription_plans_active_idx
  ON public.subscription_plans (active, sort_order);

-- Exactly three fixed plans, one per kind: Buying, Selling, Buying + Selling
-- (scripts/fixed-plans-migration.sql, 2026-11-10). Moderators edit, never add.
CREATE UNIQUE INDEX IF NOT EXISTS subscription_plans_kind_unique
  ON public.subscription_plans (kind);

CREATE TABLE IF NOT EXISTS public.aggregator_subscriptions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregator_id   uuid NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  plan_id         uuid REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  kind            text NOT NULL,
  source          text NOT NULL,
  status          text NOT NULL DEFAULT 'active',
  starts_at       timestamptz NOT NULL DEFAULT now(),
  ends_at         timestamptz,
  amount_paid     numeric(10,2) NOT NULL DEFAULT 0,
  plan_name       text,
  price_actual    numeric(10,2),
  granted_by      uuid REFERENCES public.moderators(id) ON DELETE SET NULL,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_kind_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_kind_check
  CHECK (kind IN ('buying', 'selling', 'combined'));
ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_source_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_source_check
  CHECK (source IN ('payment', 'free_plan', 'manual', 'free_forever'));
ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_status_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_status_check
  CHECK (status IN ('pending', 'active', 'cancelled'));
ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_dates_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_dates_check
  CHECK (
    (ends_at IS NULL OR ends_at > starts_at)
    -- Only a moderator's grant may run forever; anything bought or free has an end.
    AND (ends_at IS NOT NULL OR source IN ('free_forever', 'manual'))
  );
ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_amount_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_amount_check
  CHECK (amount_paid >= 0 AND (source = 'payment' OR amount_paid = 0));

CREATE INDEX IF NOT EXISTS aggregator_subscriptions_holder_idx
  ON public.aggregator_subscriptions (aggregator_id, status, ends_at);

-- ── Security ─────────────────────────────────────────────────────
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aggregator_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.subscription_plans FROM anon, authenticated;
GRANT SELECT ON public.subscription_plans TO anon, authenticated;
DROP POLICY IF EXISTS subscription_plans_public_read ON public.subscription_plans;
CREATE POLICY subscription_plans_public_read ON public.subscription_plans
  FOR SELECT TO anon, authenticated USING (active = true);

REVOKE ALL ON public.aggregator_subscriptions FROM anon, authenticated;
-- (no policies: service role only)

-- ── Aggregator subscription payments (scripts/subscription-payments-migration.sql, 2026-11-04) ──
ALTER TABLE public.aggregator_subscriptions
  ADD COLUMN IF NOT EXISTS cashfree_order_id text,
  ADD COLUMN IF NOT EXISTS payment_ref       text,
  ADD COLUMN IF NOT EXISTS payment_label     text,
  ADD COLUMN IF NOT EXISTS paid_at           timestamptz,
  ADD COLUMN IF NOT EXISTS receipt_no        text,
  ADD COLUMN IF NOT EXISTS duration_days     integer,
  ADD COLUMN IF NOT EXISTS start_mode        text NOT NULL DEFAULT 'now';

CREATE UNIQUE INDEX IF NOT EXISTS aggregator_subscriptions_cashfree_order_idx
  ON public.aggregator_subscriptions (cashfree_order_id) WHERE cashfree_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS aggregator_subscriptions_receipt_idx
  ON public.aggregator_subscriptions (receipt_no) WHERE receipt_no IS NOT NULL;

ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_start_mode_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_start_mode_check
  CHECK (start_mode IN ('now', 'after_current'));
ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_duration_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_duration_check
  CHECK (duration_days IS NULL OR duration_days BETWEEN 1 AND 3650);
-- A payment row only counts once it is really paid: an ACTIVE payment row must
-- name its Cashfree order and when it was paid.
ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_paid_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_paid_check
  CHECK (source <> 'payment' OR status <> 'active' OR (cashfree_order_id IS NOT NULL AND paid_at IS NOT NULL));
-- Only payment rows carry a Cashfree order.
ALTER TABLE public.aggregator_subscriptions DROP CONSTRAINT IF EXISTS aggregator_subscriptions_cashfree_check;
ALTER TABLE public.aggregator_subscriptions ADD CONSTRAINT aggregator_subscriptions_cashfree_check
  CHECK (cashfree_order_id IS NULL OR source = 'payment');

CREATE INDEX IF NOT EXISTS aggregator_subscriptions_ending_idx
  ON public.aggregator_subscriptions (status, ends_at);

CREATE TABLE IF NOT EXISTS public.subscription_listing_holds (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregator_id   uuid NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  listing_id      uuid NOT NULL REFERENCES public.produce_listings(id) ON DELETE CASCADE,
  previous_status text NOT NULL,
  held_at         timestamptz NOT NULL DEFAULT now(),
  held_by         uuid REFERENCES public.moderators(id) ON DELETE SET NULL,
  released_at     timestamptz
);
-- A listing is held at most once at a time.
CREATE UNIQUE INDEX IF NOT EXISTS subscription_listing_holds_open_idx
  ON public.subscription_listing_holds (listing_id) WHERE released_at IS NULL;
CREATE INDEX IF NOT EXISTS subscription_listing_holds_agg_idx
  ON public.subscription_listing_holds (aggregator_id, released_at);

ALTER TABLE public.subscription_listing_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_listing_holds FROM anon, authenticated;
-- (no policies: service role only)

-- ── Bulk orders (scripts/bulk-orders-migration.sql, 2026-11-04) ──
ALTER TABLE public.produce_listings
  ADD COLUMN IF NOT EXISTS wholesale_transport_rates jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_transport_rates_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_transport_rates_check
  CHECK (jsonb_typeof(wholesale_transport_rates) = 'object');

-- ── Selling in packs (scripts/pack-pricing-migration.sql, 2026-11-10) ──
ALTER TABLE public.produce_listings
  ADD COLUMN IF NOT EXISTS retail_pack_size numeric(10,3),
  ADD COLUMN IF NOT EXISTS retail_pack_price numeric(8,2),
  ADD COLUMN IF NOT EXISTS retail_pack_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS wholesale_pack_price numeric(8,2);

-- A retail pack is a size AND a price, or neither; tiers only with a pack.
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_retail_pack_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_retail_pack_check
  CHECK (
    (retail_pack_size IS NULL AND retail_pack_price IS NULL)
    -- IS NOT NULL spelled out: a bare "> 0" on a NULL passes a CHECK.
    OR (retail_pack_size IS NOT NULL AND retail_pack_price IS NOT NULL AND retail_pack_size > 0 AND retail_pack_price > 0)
  );
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_retail_pack_tiers_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_retail_pack_tiers_check
  CHECK (
    jsonb_typeof(retail_pack_tiers) = 'array'
    AND jsonb_array_length(retail_pack_tiers) <= 2
    AND (retail_pack_size IS NOT NULL OR jsonb_array_length(retail_pack_tiers) = 0)
  );

-- A wholesale pack price only goes with a wholesale pack size.
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_wholesale_pack_price_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_wholesale_pack_price_check
  CHECK (wholesale_pack_price IS NULL OR (wholesale_pack_price > 0 AND wholesale_pack_size IS NOT NULL));

-- ── Delivery step: courier type / cargo services / who pays (scripts/courier-options-migration.sql, 2026-11-10) ──
ALTER TABLE public.produce_listings
  ADD COLUMN IF NOT EXISTS courier_type text,
  ADD COLUMN IF NOT EXISTS cargo_services jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS delivery_paid_by text;

ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_courier_type_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_courier_type_check
  CHECK (courier_type IS NULL OR courier_type IN ('local', 'cargo'));

ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_delivery_paid_by_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_delivery_paid_by_check
  CHECK (delivery_paid_by IS NULL OR delivery_paid_by IN ('farmer', 'buyer'));

-- Cargo needs at least one service; nothing else may carry a list.
-- (IS NOT NULL spelled out where it matters: a bare comparison on NULL passes a CHECK.)
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_cargo_services_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_cargo_services_check
  CHECK (
    jsonb_typeof(cargo_services) = 'array'
    AND jsonb_array_length(cargo_services) <= 12
    AND (
      (courier_type IS NOT NULL AND courier_type = 'cargo' AND jsonb_array_length(cargo_services) >= 1)
      OR ((courier_type IS NULL OR courier_type <> 'cargo') AND jsonb_array_length(cargo_services) = 0)
    )
  );

-- A courier type always says who pays.
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_courier_paid_by_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_courier_paid_by_check
  CHECK (courier_type IS NULL OR delivery_paid_by IS NOT NULL);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cargo_service text,
  ADD COLUMN IF NOT EXISTS cargo_paid_by text;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_cargo_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_cargo_check
  CHECK (
    (cargo_service IS NULL AND cargo_paid_by IS NULL)
    OR (cargo_service IS NOT NULL AND cargo_paid_by IS NOT NULL
        AND cargo_paid_by IN ('farmer', 'buyer')
        AND length(btrim(cargo_service)) BETWEEN 1 AND 40)
  );

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS buyer_aggregator_id uuid REFERENCES public.farmers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transport_charge    numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transport_state     text;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_transport_charge_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_transport_charge_check
  CHECK (transport_charge >= 0);
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_transport_state_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_transport_state_check
  -- 'IN' = anywhere in India (scripts/all-india-transport-migration.sql, 2026-11-11).
  CHECK (transport_state IS NULL OR transport_state IN ('AP', 'TG', 'IN'));
-- A bulk purchase is wholesale, online-paid, and not also a household order.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_bulk_purchase_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_bulk_purchase_check
  CHECK (buyer_aggregator_id IS NULL OR (order_type = 'wholesale' AND payment_method = 'cashfree' AND consumer_id IS NULL));

CREATE INDEX IF NOT EXISTS orders_buyer_aggregator_idx
  ON public.orders (buyer_aggregator_id, created_at DESC) WHERE buyer_aggregator_id IS NOT NULL;

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS bulk_fee_percent numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.platform_settings DROP CONSTRAINT IF EXISTS platform_settings_bulk_fee_check;
ALTER TABLE public.platform_settings ADD CONSTRAINT platform_settings_bulk_fee_check
  CHECK (bulk_fee_percent >= 0 AND bulk_fee_percent <= 100);

-- ── Selling lock (scripts/selling-lock-migration.sql, 2026-11-04) ──
CREATE OR REPLACE FUNCTION public.aggregator_can_sell(p_farmer uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.aggregator_subscriptions s
    WHERE s.aggregator_id = p_farmer
      AND s.status = 'active'
      AND s.kind IN ('selling', 'combined')
      AND s.starts_at <= now()
      AND (s.ends_at IS NULL OR s.ends_at > now())
  )
$$;
REVOKE ALL ON FUNCTION public.aggregator_can_sell(uuid) FROM PUBLIC, anon, authenticated;

-- The trigger that blocked an aggregator's produce going on sale without a
-- plan was dropped on 2026-11-27 (selling-visibility below replaces it).

-- ── Selling visibility (scripts/selling-visibility-migration.sql, 2026-11-27) ──
-- An aggregator may always add produce; buyers see it only while
-- farmers.selling_until is in the future (src/lib/sellerVisibility.ts).
ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS selling_until timestamptz;
GRANT SELECT (selling_until) ON public.farmers TO anon, authenticated;

-- The end of the selling cover. Rows bought "after the current plan" chain
-- straight on from it, so the latest end is the end of the cover.
CREATE OR REPLACE FUNCTION public.refresh_selling_until(p_farmer uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v timestamptz;
BEGIN
  SELECT max(COALESCE(s.ends_at, 'infinity'::timestamptz)) INTO v
  FROM public.aggregator_subscriptions s
  WHERE s.aggregator_id = p_farmer
    AND s.status = 'active'
    AND s.kind IN ('selling', 'combined');
  PERFORM set_config('yff.selling_refresh', 'on', true);
  UPDATE public.farmers SET selling_until = v
  WHERE id = p_farmer AND selling_until IS DISTINCT FROM v;
  PERFORM set_config('yff.selling_refresh', 'off', true);
END
$$;
REVOKE ALL ON FUNCTION public.refresh_selling_until(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.aggregator_subscriptions_sync_selling()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND NEW.aggregator_id IS DISTINCT FROM OLD.aggregator_id) THEN
    PERFORM public.refresh_selling_until(OLD.aggregator_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN PERFORM public.refresh_selling_until(NEW.aggregator_id); END IF;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.aggregator_subscriptions_sync_selling() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS aggregator_subscriptions_selling_until ON public.aggregator_subscriptions;
CREATE TRIGGER aggregator_subscriptions_selling_until
  AFTER INSERT OR UPDATE OR DELETE ON public.aggregator_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.aggregator_subscriptions_sync_selling();

-- Nobody else may change selling_until (a profile save, a moderator edit…).
CREATE OR REPLACE FUNCTION public.farmers_guard_selling_until()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('yff.selling_refresh', true) IS DISTINCT FROM 'on' THEN
    IF TG_OP = 'INSERT' THEN NEW.selling_until := NULL;
    ELSE NEW.selling_until := OLD.selling_until;
    END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.farmers_guard_selling_until() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS farmers_selling_until_guard ON public.farmers;
CREATE TRIGGER farmers_selling_until_guard
  BEFORE INSERT OR UPDATE ON public.farmers
  FOR EACH ROW EXECUTE FUNCTION public.farmers_guard_selling_until();

-- Fill it for every aggregator that exists today.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.farmers WHERE account_type = 'aggregator' LOOP
    PERFORM public.refresh_selling_until(r.id);
  END LOOP;
END
$$;

-- The old selling lock is gone: adding / re-listing produce is always allowed.
DROP TRIGGER IF EXISTS produce_listings_selling_plan ON public.produce_listings;
DROP FUNCTION IF EXISTS public.enforce_aggregator_selling_plan();


-- ============================================================================
-- Seller writes lockdown (scripts/seller-writes-lockdown.sql, 2026-11-05)
-- The anon key ships in the website's JavaScript: it may READ public data
-- only. Every write to these tables goes through a login-checked server route.
-- ============================================================================

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES
  ON public.produce_listings, public.harvests, public.media, public.farmers
  FROM anon, authenticated;
REVOKE ALL ON public.demand_intents FROM anon, authenticated;
REVOKE SELECT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES
  ON public.notify_requests FROM anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.decrement_stock(uuid, numeric),
                           public.increment_stock(uuid, numeric),
                           public.decrement_harvest_stock(uuid, numeric),
                           public.increment_harvest_stock(uuid, numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_stock(uuid, numeric),
                          public.increment_stock(uuid, numeric),
                          public.decrement_harvest_stock(uuid, numeric),
                          public.increment_harvest_stock(uuid, numeric)
  TO service_role;

-- Aggregators' growers (20260811_aggregator.sql): name + village only.
DO $$
BEGIN
  IF to_regclass('public.source_farmers') IS NOT NULL THEN
    REVOKE ALL ON public.source_farmers FROM anon, authenticated;
    GRANT SELECT (id, aggregator_id, name, village, created_at, updated_at)
      ON public.source_farmers TO anon, authenticated;
  END IF;
END $$;

-- Product reviews: no phone, account or order id for the browser
-- (scripts/produce-reviews-phone-lockdown.sql, 2026-12-30).
REVOKE ALL ON public.produce_reviews FROM anon, authenticated;
GRANT SELECT (id, produce_listing_id, farmer_id, reviewer_name, star_rating, review_text, approved, created_at)
  ON public.produce_reviews TO anon, authenticated;

-- farm-images storage: see scripts/storage-buckets-all.sql (no public write
-- or list policy; 8 MB; photos only).


-- ============================================================================
-- Transport billed after delivery: per km + cargo bill
-- (scripts/transport-bill-migration.sql, 2026-11-05). orders stays server-only.
-- The cargo-bills bucket is in scripts/storage-buckets-all.sql (private).
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS transport_mode text,
  ADD COLUMN IF NOT EXISTS transport_rate numeric(12,2),
  ADD COLUMN IF NOT EXISTS transport_km numeric(10,2),
  ADD COLUMN IF NOT EXISTS transport_bill_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS transport_bill_path text,
  ADD COLUMN IF NOT EXISTS transport_billed_at timestamptz,
  ADD COLUMN IF NOT EXISTS transport_paid_at timestamptz;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_transport_mode_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_transport_mode_check
  CHECK (transport_mode IS NULL OR transport_mode IN ('per_km', 'cargo_bill'));

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_transport_bill_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_transport_bill_check CHECK (
  (transport_rate IS NULL OR transport_rate > 0)
  AND (transport_km IS NULL OR (transport_km > 0 AND transport_km <= 5000))
  AND (transport_bill_amount IS NULL OR (transport_bill_amount >= 0 AND transport_bill_amount <= 9999999.99))
  AND (transport_paid_at IS NULL OR transport_billed_at IS NOT NULL)
);


-- ============================================================================
-- Retail produce: Local only / Transportable across AP & TG
-- (scripts/retail-reach-migration.sql, 2026-11-05). Public product info like
-- the price; writes stay server-only.
-- ============================================================================

ALTER TABLE public.produce_listings
  ADD COLUMN IF NOT EXISTS retail_reach text NOT NULL DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS retail_transport_rates jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_retail_reach_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_retail_reach_check
  CHECK (retail_reach IN ('local', 'transport'));

ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_retail_rates_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_retail_rates_check
  CHECK (jsonb_typeof(retail_transport_rates) = 'object');


-- English + Telugu copies of farmer-typed produce text (scripts/listing-translations-migration.sql, 2026-11-20).
ALTER TABLE public.produce_listings
  ADD COLUMN IF NOT EXISTS translations jsonb;


-- ============================================================================
-- Delivery settings on the farmer profile (scripts/delivery-settings-migration.sql, 2026-11-27)
-- Cargo services / who pays / local charge & radius set once per farmer;
-- a produce only picks Local / Cargo / Both, and triggers copy the rest.
-- ============================================================================
ALTER TABLE public.farmers
  ADD COLUMN IF NOT EXISTS cargo_services jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS cargo_paid_by text,
  ADD COLUMN IF NOT EXISTS local_paid_by text,
  ADD COLUMN IF NOT EXISTS local_delivery_charge numeric(10,2),
  ADD COLUMN IF NOT EXISTS local_radius_km integer;

ALTER TABLE public.farmers DROP CONSTRAINT IF EXISTS farmers_delivery_settings_check;
ALTER TABLE public.farmers ADD CONSTRAINT farmers_delivery_settings_check CHECK (
  jsonb_typeof(cargo_services) = 'array'
  AND jsonb_array_length(cargo_services) <= 12
  AND (cargo_paid_by IS NULL OR cargo_paid_by IN ('farmer', 'buyer'))
  AND (local_paid_by IS NULL OR local_paid_by IN ('farmer', 'buyer'))
  AND (local_delivery_charge IS NULL OR (local_delivery_charge >= 0 AND local_delivery_charge <= 99999))
  AND (local_radius_km IS NULL OR (local_radius_km BETWEEN 1 AND 500))
);

-- 'both' joins local / cargo; a cargo or both produce lists ≥ 1 service.
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_courier_type_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_courier_type_check
  CHECK (courier_type IS NULL OR courier_type IN ('local', 'cargo', 'both'));
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_cargo_services_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_cargo_services_check
  CHECK (
    jsonb_typeof(cargo_services) = 'array'
    AND jsonb_array_length(cargo_services) <= 12
    AND (
      (courier_type IS NOT NULL AND courier_type IN ('cargo', 'both') AND jsonb_array_length(cargo_services) >= 1)
      OR ((courier_type IS NULL OR courier_type = 'local') AND jsonb_array_length(cargo_services) = 0)
    )
  );

-- Back-fill each farmer's profile from the produce they already have, so no
-- one has to type anything again: every cargo service any produce lists, the
-- cargo payer most of their cargo produce use, and the newest local produce's
-- payer / charge / radius.
UPDATE public.farmers f SET
  cargo_services = COALESCE((
    SELECT jsonb_agg(DISTINCT s.svc ORDER BY s.svc) FROM (
      SELECT jsonb_array_elements_text(p.cargo_services) AS svc
      FROM public.produce_listings p
      WHERE p.farmer_id = f.id AND p.courier_type = 'cargo'
    ) s
  ), '[]'::jsonb),
  cargo_paid_by = (
    SELECT p.delivery_paid_by FROM public.produce_listings p
    WHERE p.farmer_id = f.id AND p.courier_type = 'cargo' AND p.delivery_paid_by IS NOT NULL
    GROUP BY p.delivery_paid_by ORDER BY count(*) DESC, p.delivery_paid_by DESC LIMIT 1
  )
WHERE jsonb_array_length(f.cargo_services) = 0
  AND EXISTS (SELECT 1 FROM public.produce_listings p WHERE p.farmer_id = f.id AND p.courier_type = 'cargo');

-- Never more than 12 services (the profile CHECK).
UPDATE public.farmers SET cargo_services = (
  SELECT jsonb_agg(v) FROM (SELECT v FROM jsonb_array_elements(cargo_services) WITH ORDINALITY t(v, i) ORDER BY i LIMIT 12) x
) WHERE jsonb_array_length(cargo_services) > 12;

UPDATE public.farmers f SET (local_paid_by, local_delivery_charge, local_radius_km) = (
  SELECT p.delivery_paid_by,
         CASE WHEN p.delivery_paid_by = 'buyer' THEN p.delivery_charge ELSE NULL END,
         CASE WHEN p.delivery_radius_km BETWEEN 1 AND 500 THEN p.delivery_radius_km::integer ELSE NULL END
  FROM public.produce_listings p
  WHERE p.farmer_id = f.id AND p.courier_type = 'local' AND p.delivery_paid_by IS NOT NULL
  ORDER BY p.created_at DESC LIMIT 1
)
WHERE f.local_paid_by IS NULL
  AND EXISTS (SELECT 1 FROM public.produce_listings p WHERE p.farmer_id = f.id AND p.courier_type = 'local' AND p.delivery_paid_by IS NOT NULL);

-- Copy the profile onto a produce whenever its delivery is saved.
CREATE OR REPLACE FUNCTION public.produce_listings_delivery_from_profile()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE f record;
BEGIN
  IF NEW.courier_type IS NULL THEN RETURN NEW; END IF;
  SELECT cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km
    INTO f FROM public.farmers WHERE id = NEW.farmer_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  IF NEW.courier_type IN ('cargo', 'both') THEN
    IF jsonb_array_length(COALESCE(f.cargo_services, '[]'::jsonb)) = 0 THEN
      RAISE EXCEPTION 'CARGO_PROFILE_REQUIRED: add your cargo services in your profile first.' USING ERRCODE = 'P0001';
    END IF;
    NEW.cargo_services := f.cargo_services;
    NEW.delivery_paid_by := COALESCE(f.cargo_paid_by, 'buyer');
    NEW.retail_reach := 'transport';
    NEW.retail_transport_rates := '{"AP": 0, "TG": 0}'::jsonb;
  ELSE
    NEW.cargo_services := '[]'::jsonb;
    NEW.delivery_paid_by := COALESCE(f.local_paid_by, 'farmer');
    NEW.retail_reach := 'local';
    NEW.retail_transport_rates := '{}'::jsonb;
  END IF;

  IF NEW.courier_type IN ('local', 'both') THEN
    NEW.delivery_charge := CASE WHEN f.local_paid_by = 'buyer' THEN COALESCE(f.local_delivery_charge, 0) ELSE 0 END;
    NEW.delivery_radius_km := f.local_radius_km;
  ELSE
    -- Nothing for cargo is paid online: ToPay, or the farmer pays it.
    NEW.delivery_charge := 0;
    NEW.delivery_radius_km := NULL;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.produce_listings_delivery_from_profile() FROM PUBLIC, anon, authenticated;

-- Only when the delivery is (re)saved — never on stock / status updates.
DROP TRIGGER IF EXISTS produce_listings_delivery_profile ON public.produce_listings;
CREATE TRIGGER produce_listings_delivery_profile
  BEFORE INSERT OR UPDATE OF courier_type, cargo_services, delivery_paid_by, delivery_charge, delivery_radius_km, delivery_mode
  ON public.produce_listings
  FOR EACH ROW EXECUTE FUNCTION public.produce_listings_delivery_from_profile();

-- Profile changed → re-copy onto every produce that is delivered.
CREATE OR REPLACE FUNCTION public.farmers_delivery_settings_sync()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.produce_listings SET courier_type = courier_type
  WHERE farmer_id = NEW.id AND courier_type IS NOT NULL;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.farmers_delivery_settings_sync() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS farmers_delivery_settings_sync ON public.farmers;
CREATE TRIGGER farmers_delivery_settings_sync
  AFTER UPDATE OF cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km
  ON public.farmers
  FOR EACH ROW
  WHEN (OLD.cargo_services IS DISTINCT FROM NEW.cargo_services
     OR OLD.cargo_paid_by IS DISTINCT FROM NEW.cargo_paid_by
     OR OLD.local_paid_by IS DISTINCT FROM NEW.local_paid_by
     OR OLD.local_delivery_charge IS DISTINCT FROM NEW.local_delivery_charge
     OR OLD.local_radius_km IS DISTINCT FROM NEW.local_radius_km)
  EXECUTE FUNCTION public.farmers_delivery_settings_sync();

-- Line every existing produce up with its (back-filled) profile once.
UPDATE public.produce_listings SET courier_type = courier_type WHERE courier_type IS NOT NULL;


-- ================================================================
-- YFF Minimum order for cargo (client card 2026-12-04)
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- Needs scripts/delivery-settings-migration.sql first.
-- Safe to run twice.
-- STATUS: see CHECK-prod-migrations.sql (#38), not this line.
-- ================================================================
--
-- A far-away buyer could order 1 bunch for ₹80 by cargo — the cargo company
-- costs more than the item and the farmer still has to pack and book it.
-- The farmer may now set an OPTIONAL minimum (₹) on their profile:
--   farmers.cargo_min_order   NULL = no minimum (cargo works as before)
-- The cart and the order route refuse a cargo parcel below it (the buyer can
-- add more, or choose pickup). Like the other delivery settings it is copied
-- onto each cargo / both produce (produce_listings.cargo_min_order) so the
-- feed and cart read it from the produce.
-- ================================================================

ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS cargo_min_order integer;
ALTER TABLE public.farmers DROP CONSTRAINT IF EXISTS farmers_cargo_min_order_check;
ALTER TABLE public.farmers ADD CONSTRAINT farmers_cargo_min_order_check
  CHECK (cargo_min_order IS NULL OR (cargo_min_order BETWEEN 1 AND 99999));

ALTER TABLE public.produce_listings ADD COLUMN IF NOT EXISTS cargo_min_order integer;
ALTER TABLE public.produce_listings DROP CONSTRAINT IF EXISTS produce_listings_cargo_min_order_check;
ALTER TABLE public.produce_listings ADD CONSTRAINT produce_listings_cargo_min_order_check
  CHECK (cargo_min_order IS NULL OR (cargo_min_order BETWEEN 1 AND 99999));

-- Same copy as delivery-settings-migration.sql, plus cargo_min_order.
CREATE OR REPLACE FUNCTION public.produce_listings_delivery_from_profile()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE f record;
BEGIN
  IF NEW.courier_type IS NULL THEN
    NEW.cargo_min_order := NULL;
    RETURN NEW;
  END IF;
  SELECT cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km, cargo_min_order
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
  ELSE
    -- Nothing for cargo is paid online: ToPay, or the farmer pays it.
    NEW.delivery_charge := 0;
    NEW.delivery_radius_km := NULL;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.produce_listings_delivery_from_profile() FROM PUBLIC, anon, authenticated;

-- Profile changed (now also the minimum) → re-copy onto every delivered produce.
DROP TRIGGER IF EXISTS farmers_delivery_settings_sync ON public.farmers;
CREATE TRIGGER farmers_delivery_settings_sync
  AFTER UPDATE OF cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km, cargo_min_order
  ON public.farmers
  FOR EACH ROW
  WHEN (OLD.cargo_services IS DISTINCT FROM NEW.cargo_services
     OR OLD.cargo_paid_by IS DISTINCT FROM NEW.cargo_paid_by
     OR OLD.local_paid_by IS DISTINCT FROM NEW.local_paid_by
     OR OLD.local_delivery_charge IS DISTINCT FROM NEW.local_delivery_charge
     OR OLD.local_radius_km IS DISTINCT FROM NEW.local_radius_km
     OR OLD.cargo_min_order IS DISTINCT FROM NEW.cargo_min_order)
  EXECUTE FUNCTION public.farmers_delivery_settings_sync();


-- ---- local-min-order-migration.sql (2026-12-17): optional minimum for LOCAL
-- home delivery. Pickup never has one. Replaces the copy + sync above. ----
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


-- ================================================================
-- YFF: English + Telugu copies of the farmer's story (2026-12-05)
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- Safe to run twice.
-- STATUS: see CHECK-prod-migrations.sql (#40), not this line.
-- ================================================================
--
-- The farm page's "How we grow" (farmers.story_quote) and an aggregator's
-- "How we aggregate" (farmers.how_we_aggregate) were shown exactly as typed,
-- so an English reader saw Telugu and the other way round. Same fix as the
-- produce texts (listing-translations-migration.sql): one jsonb column,
--   { "story_quote": { "of": "<text translated>", "en": "...", "te": "...", "v": 2 }, ... }
-- filled by the server with Gemini (src/lib/listingTranslate.ts) after a
-- profile save, and for older profiles a few at a time after the Farmers tab
-- is served. NULL = nothing yet; buyers then see the text as typed.
--
-- Safe before or after the code deploys: the code reads without the column
-- when it is missing.

ALTER TABLE public.farmers
  ADD COLUMN IF NOT EXISTS translations jsonb;

-- farmers has column-level grants (farmers-column-lockdown.sql): the public
-- farm page reads this with the anon key, like story_quote. No write grant —
-- only the server (service role) fills it.
GRANT SELECT (translations) ON public.farmers TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- ================================================================
-- Excel upload: remembered column / name matching (scripts/import-mapping-migration.sql, 2026-12-10)
-- ================================================================
-- Written only by the server (service role). NO grant to anon /
-- authenticated: farmers uses column grants, so it stays private.

ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS import_mapping jsonb;

NOTIFY pgrst, 'reload schema';


-- ================================================================
-- Delete my account (scripts/account-deletion-migration.sql, 2026-12-22)
-- ================================================================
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


-- ================================================================
-- content-reports-migration.sql (2026-12-31): terms of use + reports
-- ================================================================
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

NOTIFY pgrst, 'reload schema';


-- ================================================================
-- seller-signup-migration.sql (2027-01-02): seller registration in four slides
-- ================================================================
-- delivery_days: weekdays the seller delivers, 0 = Sunday … 6 = Saturday.
-- signup_step: the registration slide still to fill; NULL = finished.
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
