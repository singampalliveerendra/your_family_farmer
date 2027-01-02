import { slugHasPhone } from '@/lib/farmerSlug'
import { oldLinkOwner } from '@/lib/oldFarmerLink'
import { NextRequest, NextResponse } from 'next/server'
import { requireSeller, svc } from '@/lib/sellerAuth'
import { FARMER_SELF_COLUMNS } from '@/lib/farmerColumns'
import { sellerProfilePatch } from '@/lib/sellerWriteRules'
import { cleanOtherLinks } from '@/lib/farmerLinks'
import { reqLang, tr } from '@/lib/serverLang'
import { touchesFarmerText, translateFarmerAfterSave } from '@/lib/translateAfterSave'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// The logged-in seller's OWN profile (security fix, 2026-11-04).
//   GET   — their full row, including what the public no longer sees (phone,
//           farm address, exact location, pickup-point phones).
//   PATCH — edit it. Before, the dashboard wrote `farmers` straight from the
//           browser and the public key could rewrite ANY farmer's name, phone,
//           address or UPI ID. Now the row is pinned to the signed cookie and
//           only SELLER_PROFILE_COLUMNS can change.

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Adds `other_links` (the farmer's extra links) to the profile, read on its own
 * and best-effort: the column only exists once
 * scripts/farmer-other-links-migration.sql has run. Absent key = no column, and
 * the dashboard then hides "+ Add another link".
 */
async function withOtherLinks<T extends object>(supabase: ReturnType<typeof svc>, id: string, farmer: T): Promise<T> {
  const { data, error } = await supabase.from('farmers').select('other_links').eq('id', id).maybeSingle()
  if (error || !data) return farmer
  return { ...farmer, other_links: cleanOtherLinks((data as { other_links?: unknown }).other_links) }
}

export async function GET(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  // One read on a fully migrated database: the extra links ride along with
  // the profile instead of a second query of the same row. A database
  // without that column falls back to the reads below.
  const full = await supabase.from('farmers').select(`${FARMER_SELF_COLUMNS}, other_links`).eq('id', me.id).maybeSingle()
  if (!full.error) {
    const row = full.data as (Record<string, unknown> & { other_links?: unknown }) | null
    return NextResponse.json({ farmer: row ? { ...row, other_links: cleanOtherLinks(row.other_links) } : null })
  }
  const { data } = await supabase.from('farmers').select(FARMER_SELF_COLUMNS).eq('id', me.id).maybeSingle()
  return NextResponse.json({ farmer: data ? await withOtherLinks(supabase, me.id, data) : null })
}

export async function PATCH(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  const lang = reqLang(req)
  const t = (en: string, te: string) => tr(lang, en, te)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const { patch, refused } = sellerProfilePatch(body)
  if (refused.length) console.warn('[YFF farmer/profile] refused keys:', refused.join(', '))
  // A link never carries a phone number: keep the one they have.
  if (slugHasPhone(String(patch.slug ?? ''))) delete patch.slug
  if (!Object.keys(patch).length) return NextResponse.json({ ok: true, farmer: null })

  if ('name' in patch && (typeof patch.name !== 'string' || !patch.name.trim())) {
    return NextResponse.json({ error: t('Enter your name.', 'మీ పేరు నమోదు చేయండి.') }, { status: 400 })
  }
  if ('slug' in patch) {
    const slug = String(patch.slug ?? '').trim().toLowerCase()
    if (!SLUG_RE.test(slug) || slug.length > 80) return NextResponse.json({ error: t('That page link is not valid.', 'ఆ పేజీ లింక్ సరైనది కాదు.') }, { status: 400 })
    const { data: taken } = await supabase.from('farmers').select('id').eq('slug', slug).neq('id', me.id).maybeSingle()
    const oldOwner = taken ? null : await oldLinkOwner(supabase, slug)
    if (taken || (oldOwner && oldOwner !== me.id)) return NextResponse.json({ error: t('That page link is already taken.', 'ఆ పేజీ లింక్ ఇప్పటికే వాడుకలో ఉంది.') }, { status: 409 })
    patch.slug = slug
  }
  // Extra links: only a clean list is ever stored (safe hrefs, max 5) — the
  // browser's copy is never trusted as-is.
  if ('other_links' in patch) patch.other_links = cleanOtherLinks(patch.other_links)
  if ('phone' in patch) {
    const phone = String(patch.phone ?? '').replace(/\D/g, '').slice(-10)
    if (!/^[6-9]\d{9}$/.test(phone)) return NextResponse.json({ error: t('Enter a valid 10-digit mobile number.', 'సరైన 10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి.') }, { status: 400 })
    // The phone is how a seller logs in: never let two accounts of the same
    // kind share one (a farmer and an aggregator account may — 2026-08-12).
    const { data: clash } = await supabase.from('farmers').select('id').eq('phone', phone).eq('account_type', me.account_type ?? 'farmer').neq('id', me.id).maybeSingle()
    if (clash) return NextResponse.json({ error: t('Another account already uses this number.', 'ఈ నంబర్‌ను మరో ఖాతా ఇప్పటికే వాడుతోంది.') }, { status: 409 })
    patch.phone = phone
  }

  const { data, error } = await supabase.from('farmers').update(patch).eq('id', me.id).select(FARMER_SELF_COLUMNS).maybeSingle()
  if (error) {
    // Optional columns (soil_ph, social links) may not exist
    // on an older database — the dashboard sends those separately, best-effort.
    console.error('[YFF farmer/profile PATCH] failed:', error.message)
    return NextResponse.json({ error: t('Could not save your profile. Please try again.', 'మీ ప్రొఫైల్ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.'), detail: error.message }, { status: 500 })
  }
  // The farm story / "How we aggregate" changed: English + Telugu copies in
  // the background (src/lib/listingTranslate.ts), never holding up the save.
  if (touchesFarmerText(patch)) translateFarmerAfterSave(me.id)
  return NextResponse.json({ ok: true, farmer: data })
}
