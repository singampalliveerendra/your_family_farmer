-- import-mapping-migration.sql (2026-12-10, Excel upload — client card
-- "Bulk update price & stock", part 2)
--
-- A seller's own Excel is matched once (which column is Name / Price / Stock,
-- and "this name in my sheet = that produce"); the app remembers it here so
-- the next upload is automatic. Written only by the server (service role).
-- NOT granted to anon / authenticated: the farmers table uses column grants
-- (seller lockdown), so a new column stays private. Safe to re-run.
-- Without it the upload still works; the matching is just asked every time.

ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS import_mapping jsonb;
