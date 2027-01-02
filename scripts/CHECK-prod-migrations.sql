-- ================================================================
-- Go Grameen — is prod already migrated?
-- READ-ONLY. Changes nothing. Safe to run any time.
--
-- Run in: Supabase (PROD) > SQL Editor > New Query > Run
--
-- Every row should read PRESENT. Any MISSING row means PROD-migrations.sql
-- still needs to run (running it is safe either way — it is idempotent).
-- ================================================================

SELECT * FROM (

  -- ---- 20260811_aggregator.sql ----
  SELECT 1 AS ord, '20260811' AS migration, 'farmers.account_type' AS object,
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='account_type')
      THEN 'PRESENT' ELSE 'MISSING' END AS status
  UNION ALL
  SELECT 2, '20260811', 'farmers.approval_status',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='approval_status')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 3, '20260811', 'farmers.organic_certificate_url',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='organic_certificate_url')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 4, '20260811', 'source_farmers (table)',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_name='source_farmers')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 5, '20260811', 'source_farmers.village',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='source_farmers' AND column_name='village')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 6, '20260811', 'payout_accounts (table)',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_name='payout_accounts')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 7, '20260811', 'harvests.source_farmer_id',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='harvests' AND column_name='source_farmer_id')
      THEN 'PRESENT' ELSE 'MISSING' END

  -- ---- 20260812_farmer_method_organic.sql ----
  UNION ALL
  SELECT 8, '20260812', 'farmers_method_check allows organic',
    CASE WHEN EXISTS (SELECT 1 FROM pg_constraint
      WHERE conname='farmers_method_check'
        AND pg_get_constraintdef(oid) LIKE '%organic%')
      THEN 'PRESENT' ELSE 'MISSING' END

  -- ---- 20260814_source_farmer_on_produce.sql ----
  UNION ALL
  SELECT 9, '20260814', 'produce_listings.source_farmer_id',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='source_farmer_id')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 10, '20260814', 'trigger produce_listings_source_farmer_trigger',
    CASE WHEN EXISTS (SELECT 1 FROM pg_trigger
      WHERE tgname='produce_listings_source_farmer_trigger' AND NOT tgisinternal)
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 11, '20260814', 'trigger harvests_source_farmer_trigger',
    CASE WHEN EXISTS (SELECT 1 FROM pg_trigger
      WHERE tgname='harvests_source_farmer_trigger' AND NOT tgisinternal)
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- The 20260814 trigger INHERITS the listing's farmer; the 20260811 version
  -- raised an error instead. Same trigger name, different body — so this is the
  -- one check that tells you whether 20260814 actually replaced 20260811.
  SELECT 12, '20260814', 'harvest trigger is the INHERIT version (not 20260811)',
    CASE WHEN EXISTS (SELECT 1 FROM pg_proc
      WHERE proname='enforce_harvest_source_farmer'
        AND prosrc LIKE '%Set it on the produce first%')
      THEN 'PRESENT' ELSE 'MISSING' END

  UNION ALL

  -- ---- sale-step-migration.sql (part-units: 250 g of mirchi) ----
  -- MISSING here means EVERY produce edit fails, not just the step feature:
  -- the farmer/moderator forms always send sale_step, so PostgREST rejects the
  -- whole row with "Could not find the 'sale_step' column ... in the schema cache".
  SELECT 13, 'sale-step', 'produce_listings.sale_step',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='sale_step')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- The column alone is not enough: an integer stock_qty silently truncates
  -- 0.25 kg to 0, so the widening half of the migration has to be there too.
  SELECT 14, 'sale-step', 'produce_listings.stock_qty is fractional',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='stock_qty'
        AND numeric_scale > 0)
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- consumer-saved-address-migration.sql. Without it /api/consumer/profile
  -- 500s and the cart just shows the plain address form every time.
  SELECT 15, 'saved-address', 'consumers_auth.address_line',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='consumers_auth' AND column_name='address_line')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- wholesale-migration.sql. Without it the Retail/Wholesale/Both picker still
  -- saves Retail, but Wholesale or Both is refused ("not switched on yet").
  SELECT 16, 'wholesale', 'produce_listings.sale_mode',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='sale_mode')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 17, 'wholesale', 'orders.order_type',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='orders' AND column_name='order_type')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- subscription-migration.sql. Without it the homepage shows "Plans coming
  -- soon" and the moderator Plans screen cannot save.
  SELECT 18, 'subscriptions', 'subscription_plans table',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_name='subscription_plans')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 19, 'subscriptions', 'aggregator_subscriptions table',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_name='aggregator_subscriptions')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- subscription-payments-migration.sql. Without it an aggregator cannot pay
  -- for a plan (start refuses) and moderators cannot hide/restore listings.
  SELECT 20, 'subscription-payments', 'aggregator_subscriptions.cashfree_order_id',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='aggregator_subscriptions' AND column_name='cashfree_order_id')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 21, 'subscription-payments', 'subscription_listing_holds table',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_name='subscription_listing_holds')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- bulk-orders-migration.sql. Without it Wholesale/Both produce cannot be
  -- saved (transport rates column) and aggregators cannot order in bulk.
  SELECT 22, 'bulk-orders', 'produce_listings.wholesale_transport_rates',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='wholesale_transport_rates')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 23, 'bulk-orders', 'orders.buyer_aggregator_id',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='orders' AND column_name='buyer_aggregator_id')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- selling-lock-migration.sql. Its trigger is DROPPED again by #36
  -- (selling-visibility, 2026-11-27), so it counts as done once #36 ran.
  SELECT 24, 'selling-lock', 'trigger produce_listings_selling_plan (or #36)',
    CASE WHEN EXISTS (SELECT 1 FROM pg_trigger
      WHERE tgname='produce_listings_selling_plan' AND NOT tgisinternal)
      OR EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='selling_until')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- seller-writes-lockdown.sql. Run it only AFTER the code that moves seller
  -- writes to server routes is live on prod. MISSING here = anyone can still
  -- edit any farmer's produce, or read farmers' phones / buyers' requests.
  SELECT 25, 'seller-lockdown', 'anon cannot write produce_listings',
    CASE WHEN NOT has_table_privilege('anon', 'public.produce_listings', 'INSERT,UPDATE,DELETE')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 26, 'seller-lockdown', 'anon cannot read farmers.phone',
    CASE WHEN NOT has_column_privilege('anon', 'public.farmers', 'phone', 'SELECT')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 27, 'seller-lockdown', 'anon cannot read demand_intents',
    CASE WHEN NOT has_table_privilege('anon', 'public.demand_intents', 'SELECT')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 28, 'seller-lockdown', 'no public upload to farm-images',
    CASE WHEN NOT EXISTS (SELECT 1 FROM pg_policy
      WHERE polrelid = 'storage.objects'::regclass AND polname = 'farm-images public upload')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- transport-bill-migration.sql. Without it per-km / cargo-bill lots cannot
  -- be ordered (checkout answers "not switched on yet").
  SELECT 29, 'transport-bill', 'orders.transport_mode',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='orders' AND column_name='transport_mode')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  SELECT 30, 'transport-bill', 'cargo-bills bucket (private)',
    CASE WHEN EXISTS (SELECT 1 FROM storage.buckets WHERE id='cargo-bills' AND public = false)
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- retail-reach-migration.sql (needs bulk-orders first: orders.transport_charge).
  SELECT 31, 'retail-reach', 'produce_listings.retail_reach',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='retail_reach')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- fixed-plans-migration.sql (needs subscription-migration.sql first). Without
  -- it the moderator Plans screen shows "not set up" and no plan can be sold.
  SELECT 32, 'fixed-plans', 'subscription_plans_kind_unique index',
    CASE WHEN EXISTS (SELECT 1 FROM pg_indexes
      WHERE indexname='subscription_plans_kind_unique')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- pack-pricing-migration.sql (needs wholesale-migration.sql first). Without
  -- it no produce can be saved as wholesale/both (the pack price column is
  -- missing) and orders cannot read retail packs.
  SELECT 33, 'pack-pricing', 'produce_listings.retail_pack_price',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='retail_pack_price')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- courier-options-migration.sql (needs retail-reach-migration.sql first).
  -- Without it a Cargo choice is refused with a friendly message; Local and
  -- Pickup still save (the routes retry without the new columns).
  SELECT 34, 'courier-options', 'produce_listings.courier_type',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='courier_type')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- all-india-transport-migration.sql (needs wholesale + bulk-orders first).
  -- Without it a wholesale lot saved with "transport anywhere in India" and a
  -- bulk order delivered that way are refused by the database.
  SELECT 35, 'all-india-transport', 'wholesale transport allows IN',
    CASE WHEN EXISTS (SELECT 1 FROM pg_constraint
      WHERE conname='produce_listings_wholesale_transport_check'
        AND pg_get_constraintdef(oid) LIKE '%IN%')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- selling-visibility-migration.sql (needs subscription + selling-lock first).
  -- Without it aggregators WITHOUT a Selling plan stay visible to buyers (the
  -- app falls back to showing everyone), and the old lock still blocks adding.
  SELECT 36, 'selling-visibility', 'farmers.selling_until',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='selling_until')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- delivery-settings-migration.sql (needs courier-options first). Without it
  -- a produce can't be saved as Cargo / Both (the farmer has nowhere to keep
  -- their cargo services) and the profile's Delivery settings stay hidden.
  SELECT 37, 'delivery-settings', 'farmers.cargo_paid_by',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='cargo_paid_by')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- cargo-min-order-migration.sql (needs #37). Without it the farmer's
  -- optional "Minimum order for cargo" can't be saved; cargo works with no
  -- minimum, as before.
  SELECT 38, 'cargo-min-order', 'farmers.cargo_min_order',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='cargo_min_order')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- listing-translations-migration.sql. Without it produce text shows only
  -- as the farmer typed it (no English / Telugu copy).
  SELECT 39, 'listing-translations', 'produce_listings.translations',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='produce_listings' AND column_name='translations')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- farmer-translations-migration.sql. Without it the farm story and
  -- "How we aggregate" show only as typed.
  SELECT 40, 'farmer-translations', 'farmers.translations',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='translations')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- harvest-audit-migration.sql (needs audit-log-migration.sql). Without it
  -- quick-edit / Excel stock changes are saved but leave no history.
  SELECT 41, 'harvest-audit', 'trigger trg_audit_harvests',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.triggers
      WHERE event_object_table='harvests' AND trigger_name='trg_audit_harvests')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- import-mapping-migration.sql. Without it the Excel upload works but asks
  -- for the column / name matching every time.
  SELECT 42, 'import-mapping', 'farmers.import_mapping',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='import_mapping')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- local-min-order-migration.sql (needs #37 + #38). Without it the
  -- "Minimum order for home delivery" box is hidden and nothing is checked.
  SELECT 43, 'local-min-order', 'farmers.local_min_order',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name='farmers' AND column_name='local_min_order')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- account-deletion-migration.sql. Without it "Delete my account" and the
  -- moderator's Account deletions page say "not set up yet". Google Play needs
  -- it before the app is submitted.
  SELECT 44, 'account-deletion', 'account_deletion_requests + delete_buyer_account()',
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_name='account_deletion_requests')
     AND EXISTS (SELECT 1 FROM pg_proc WHERE proname='delete_buyer_account')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- produce-reviews-phone-lockdown.sql (SECURITY). MISSING = anyone can read
  -- the phone number of a buyer who reviewed a product.
  SELECT 45, 'produce-reviews-phone-lockdown', 'anon cannot read produce_reviews.reviewer_phone',
    CASE WHEN has_column_privilege('anon', 'public.produce_reviews', 'reviewer_phone', 'SELECT')
      THEN 'MISSING' ELSE 'PRESENT' END
  UNION ALL
  -- content-reports-migration.sql. MISSING = "Report" does not work, and the
  -- date a buyer accepted the terms is not kept.
  SELECT 46, 'content-reports', 'content_reports + consumers_auth.terms_accepted_at',
    CASE WHEN to_regclass('public.content_reports') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='consumers_auth' AND column_name='terms_accepted_at')
      THEN 'PRESENT' ELSE 'MISSING' END
  UNION ALL
  -- seller-signup-migration.sql (needs #37). MISSING = the delivery days, farm
  -- size, organisation type and business proof given at registration are not
  -- kept, and a half-finished registration is only noticed while the village
  -- is empty.
  SELECT 47, 'seller-signup', 'farmers.delivery_days + signup_step + 4 more',
    CASE WHEN (SELECT count(*) FROM information_schema.columns
      WHERE table_schema='public' AND table_name='farmers' AND column_name IN
        ('delivery_days','signup_step','farm_size_range','org_type','business_proof_type','business_proof_no')) = 6
      THEN 'PRESENT' ELSE 'MISSING' END

) checks ORDER BY ord;


-- ================================================================
-- Would the method constraint fail? (also read-only)
--
-- 20260812 DROPs and re-ADDs farmers_method_check. If any existing row holds a
-- method outside the four allowed values, that ADD fails and the whole script
-- rolls back. This should return zero rows.
-- ================================================================
SELECT method, count(*) AS rows_that_would_block_the_migration
FROM farmers
WHERE method IS NOT NULL
  AND method NOT IN ('natural', 'organic', 'low_chemical', 'chemical')
GROUP BY method;


-- ================================================================
-- Before running #44 (account-deletion): columns its functions touch.
-- Read-only. Every row must say PRESENT, or the delete fails at run time
-- (plpgsql only checks column names when the function first runs).
-- ================================================================
SELECT t.tbl, t.col,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema='public' AND c.table_name=t.tbl AND c.column_name=t.col)
  THEN 'PRESENT' ELSE 'MISSING' END AS status
FROM (VALUES
  ('orders','buyer_email'), ('orders','delivery_landmark'), ('orders','delivery_alt_phone'),
  ('orders','buyer_aggregator_id'), ('orders','pickup_phone'), ('orders','pickup_location_phone'),
  ('produce_reviews','reviewer_phone'), ('reviews','reviewer_phone'), ('reviews','reviewer_location'),
  ('escalations','raised_by_phone'), ('escalations','raised_by_id'), ('demand_intents','consumer_id'),
  ('notify_requests','requester_phone'), ('dashboard_preferences','phone'), ('notifications','phone'),
  ('otp_sessions','phone'), ('farmer_otps','phone'), ('source_farmers','phone'), ('payout_accounts','owner_id'),
  ('harvests','paused'), ('farmers','how_we_aggregate'), ('farmers','contact_person'), ('farmers','translations'),
  ('farmers','business_cert_url'), ('farmers','organic_certificate_url'), ('farmers','other_links'),
  ('farmers','pickup_location_phones'), ('farmers','import_mapping'), ('farmers','facebook_url')
) AS t(tbl, col)
ORDER BY status, tbl, col;
