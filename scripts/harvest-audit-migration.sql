-- harvest-audit-migration.sql (2026-12-10, quick edit "save every change in history")
--
-- Stock now lives on harvests and the quick edit / Excel upload change it in
-- bulk, but only produce_listings had the audit trigger, so a stock change
-- left no trace. Attach the same trigger (log_audit_event, from
-- audit-log-migration.sql — run that first) to harvests. Safe to re-run.
-- Note: order stock decrements are logged too (one small row per order line).

DROP TRIGGER IF EXISTS trg_audit_harvests ON public.harvests;
CREATE TRIGGER trg_audit_harvests
  AFTER INSERT OR UPDATE OR DELETE ON public.harvests
  FOR EACH ROW EXECUTE FUNCTION log_audit_event();
