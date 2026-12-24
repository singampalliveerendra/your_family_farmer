-- Farmer page links without phone numbers (2026-12-24).
--
-- Sign-up used to make the link from the phone: /farmer/f-98XXXXXXXX-x1y2.
-- This gives those farmers a link from their name and remembers every old link,
-- so printed QR codes and shared links still open the right page.
--
-- ORDER: deploy the code first (it follows old links and stops making new ones
-- with a phone), then run this. The other way round, old links show "Page not
-- found" until the code is live.
-- Safe to run twice. Run on staging first, then on live.

BEGIN;

-- 1. Old links, as a hash only: they contain phone numbers, so the plain text
--    is not kept. Only the server can read this table.
CREATE TABLE IF NOT EXISTS public.farmer_old_links (
  link_hash  text PRIMARY KEY,
  farmer_id  uuid NOT NULL REFERENCES public.farmers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS farmer_old_links_farmer_idx ON public.farmer_old_links (farmer_id);
ALTER TABLE public.farmer_old_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.farmer_old_links FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.farmer_old_links TO service_role;

-- 2. Whenever a link changes, remember the one before it.
CREATE OR REPLACE FUNCTION public.remember_farmer_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- A deleted account ("~deleted-…") leaves nothing behind.
  IF left(NEW.slug, 9) = '~deleted-' THEN
    DELETE FROM farmer_old_links WHERE farmer_id = NEW.id;
    RETURN NULL;
  END IF;
  INSERT INTO farmer_old_links (link_hash, farmer_id)
  VALUES (encode(sha256(convert_to(OLD.slug, 'UTF8')), 'hex'), NEW.id)
  ON CONFLICT (link_hash) DO UPDATE SET farmer_id = EXCLUDED.farmer_id, created_at = now();
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.remember_farmer_link() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS farmers_remember_link ON public.farmers;
CREATE TRIGGER farmers_remember_link
  AFTER UPDATE OF slug ON public.farmers
  FOR EACH ROW
  WHEN (OLD.slug IS DISTINCT FROM NEW.slug AND OLD.slug IS NOT NULL)
  EXECUTE FUNCTION public.remember_farmer_link();

-- 3. A new link for every farmer whose link has a phone number in it.
DO $$
DECLARE
  f record;
  base text;
  candidate text;
BEGIN
  FOR f IN SELECT id, name FROM public.farmers WHERE slug ~ '[6-9][0-9]{9}' LOOP
    -- Same rule as slugBase() in src/lib/farmerSlug.ts.
    base := regexp_replace(lower(coalesce(f.name, '')), '[0-9][0-9[:space:]-]{6,}', ' ', 'g');
    base := btrim(left(regexp_replace(base, '[^a-z0-9]+', '-', 'g'), 40), '-');
    IF base = '' THEN base := 'farmer'; END IF;
    LOOP
      candidate := base || '-' || substr(md5(gen_random_uuid()::text), 1, 5);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.farmers WHERE slug = candidate);
    END LOOP;
    UPDATE public.farmers SET slug = candidate WHERE id = f.id;
  END LOOP;
END;
$$;

COMMIT;

-- Check: the first number must be 0.
SELECT
  (SELECT count(*) FROM public.farmers WHERE slug ~ '[6-9][0-9]{9}') AS links_with_phone,
  (SELECT count(*) FROM public.farmer_old_links) AS old_links_remembered;
