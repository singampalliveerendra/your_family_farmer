-- One-time repair (2026-12-19): harvests whose unit differs from their produce.
-- A harvest keeps its own copy of the unit from when it was logged, and the
-- buyer's card reads that copy first, so a produce changed gram → kg still
-- showed buyers "₹450/gram · 20 gram left" (Turmeric). New edits keep them in
-- step (src/lib/harvestUnit.ts); this fixes the rows from before that.
-- Numbers are NOT changed — only the unit label, as the farmer meant it.
-- Past orders keep their own unit and are not touched.

-- 1. LOOK FIRST: which harvests are out of step.
select p.name, p.unit as product_unit, h.unit as harvest_unit, h.stock_qty, h.harvested_at::date
from harvests h
join produce_listings p on p.id = h.produce_listing_id
where h.unit is distinct from p.unit and p.unit is not null
order by p.name;

-- 2. FIX: run only after checking the list above.
-- begin;
-- update harvests h
--    set unit = p.unit
--   from produce_listings p
--  where p.id = h.produce_listing_id
--    and p.unit is not null
--    and h.unit is distinct from p.unit;
-- commit;
