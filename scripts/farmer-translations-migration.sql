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
