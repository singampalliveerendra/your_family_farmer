-- ================================================================
-- YFF — Farmer's extra links ("+ Add another link")
-- Run in: Supabase Dashboard → SQL Editor → New Query → Run
-- Safe to re-run. Run AFTER farmer-social-links-migration.sql.
--
-- Besides the three fixed boxes (facebook_url, instagram_url, youtube_url) a
-- farmer can now add any other link they run — a WhatsApp group, a Telegram
-- channel, a website. Unlike those three, this set is open-ended, so it is a
-- small JSON list: [{"label": "Our WhatsApp group", "url": "https://..."}].
-- At most 5, label ≤ 30 chars; cleaned on save and again before it is shown
-- (src/lib/farmerLinks.ts).
--
-- Written only by the server (/api/farmer/profile, service role), so it gets a
-- SELECT grant for the public profile page and NO update grant for the browser.
-- ================================================================

ALTER TABLE farmers ADD COLUMN IF NOT EXISTS other_links jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'farmers_other_links_is_array') THEN
    ALTER TABLE farmers ADD CONSTRAINT farmers_other_links_is_array
      CHECK (jsonb_typeof(other_links) = 'array' AND jsonb_array_length(other_links) <= 5);
  END IF;
END $$;

COMMENT ON COLUMN farmers.other_links IS
  'Extra public links the farmer added (WhatsApp group, Telegram, website…): [{label, url}], max 5. Shown on the farmer profile.';

-- Public profile page reads it with the anon key (column-level grants, see
-- scripts/farmers-column-lockdown.sql).
GRANT SELECT (other_links) ON public.farmers TO anon, authenticated;
