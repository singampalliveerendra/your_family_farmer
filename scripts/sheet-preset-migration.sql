-- sheet-preset-migration.sql (2026-12-10, client card "Bulk update price &
-- stock", part 3)
--
-- Marks the ONE account that gets the "Upload GoDhan sheet" button (it reads
-- Approved Selling Price + Closing Stock from GoDhan's inventory workbook).
-- Set by hand, never by the app. Not granted to anon / authenticated
-- (farmers uses column grants). Safe to re-run. Without it the button is
-- simply not shown; Quick edit and Excel upload work as before.

ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS sheet_preset text;

DO $$ BEGIN
  ALTER TABLE public.farmers ADD CONSTRAINT farmers_sheet_preset_check CHECK (sheet_preset IN ('godhan'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

NOTIFY pgrst, 'reload schema';

-- Then turn it on for GoDhan's aggregator account (check the phone first):
--   UPDATE public.farmers SET sheet_preset = 'godhan'
--   WHERE phone = '<GoDhan phone>' AND account_type = 'aggregator';
