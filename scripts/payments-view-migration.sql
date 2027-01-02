-- ================================================================
-- YFF Payments: one place to see every payment and its status
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- ================================================================
--
-- There is no payments table: payment details live on each `orders` row
-- (payment_status, payment_method, gateway ids, refund columns), and every
-- payment_status change is already logged in `order_events`
-- (event_type = 'payment_change'). These are VIEWS over `orders`, not copies,
-- so they can never drift out of sync and need no trigger.
--
--   payments                -- one row per order: buyer, farmer, amounts, status
--   payment_status_summary  -- count + amount per payment_status
--
-- Reading the numbers:
--   • is_successful = payment_status 'paid' or 'completed' (the code treats the
--     two the same).
--   • A refund does NOT change payment_status — the order stays 'paid' and only
--     refund_status/refund_amount are set. net_received subtracts the refund.
--   • verified_by: 'gateway' = Cashfree/Razorpay confirmed the money;
--     'farmer' = a COD/UPI order the farmer (or rider) marked as paid.
--   • buyer_paid = produce + delivery fee + platform fee (same sum as
--     src/lib/orderReport.ts). total_price alone is the produce price.
--   • A multi-farmer checkout is ONE payment but several order rows;
--     COUNT(DISTINCT payment_ref) counts real payments.
--
-- Not readable from the app: security_invoker makes the view obey the caller's
-- rights on `orders`, and anon/authenticated get no grant at all. Read it from
-- the SQL Editor or the Table Editor (service role).
--
-- Safe to re-run (dropped and recreated — views hold no data).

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

-- verify:
-- SELECT * FROM payment_status_summary ORDER BY orders DESC;
-- SELECT verified_by, COUNT(*), SUM(net_received) FROM payments WHERE is_successful GROUP BY 1;
