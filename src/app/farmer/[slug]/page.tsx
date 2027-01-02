import { supabase } from '@/lib/supabase'
import { farmAreas } from '@/lib/farmArea'
import { retailRows } from '@/lib/wholesaleVisibility'
import { sellerOpen, type SellerVis } from '@/lib/sellerVisibility'
import { FARMER_PUBLIC_COLUMNS } from '@/lib/farmerColumns'
import { notFound, redirect } from 'next/navigation'
import { currentSlugFor } from '@/lib/oldFarmerLink'
import { dropMissingColumns } from '@/lib/missingColumn'

// Rebuilt at most once a minute (ISR) instead of on every visit. This is the
// page every shared link and QR code opens, and it reads only public data — no
// cookies — so each view used to cost a server render and five database
// queries. A farmer's own edits (UPI, stock, photos) show within 60 s; stock is
// re-checked when an order is placed, so a stale number can never oversell.
export const revalidate = 60
// No pages are built ahead of time (the list is empty); each one is built on its
// first visit and then cached as above. Without this Next treats the [slug]
// page as fully dynamic and the revalidate window is never used.
export async function generateStaticParams() {
  return []
}
import { Suspense } from 'react'
import TopNav from '@/components/farmer/TopNav'
import FarmCover from '@/components/farmer/FarmCover'
import TrustStrip from '@/components/farmer/TrustStrip'
import TabSection from '@/components/farmer/TabSection'
import { CartFab } from '@/components/consumer/Cart'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  const { data: farmer } = await supabase
    .from('farmers')
    .select('id, name, village, district, story_quote')
    .eq('slug', slug)
    .single()

  if (!farmer) return { title: 'Farmer not found' }

  const { data: firstPhoto } = await supabase
    .from('media')
    .select('url')
    .eq('farmer_id', farmer.id)
    .eq('type', 'photo')
    .order('sort_order', { ascending: true })
    .limit(1)
    .single()

  const title = `${farmer.name} — Natural farmer in ${farmer.village}`
  const description =
    farmer.story_quote ??
    `Buy natural produce directly from ${farmer.name}, ${farmer.village}, ${farmer.district}. No middlemen. No chemicals.`

  return {
    title: `${farmer.name}'s Farm — YourFamilyFarmer`,
    description,
    openGraph: {
      title,
      description,
      siteName: 'YourFamilyFarmer',
      ...(firstPhoto?.url ? { images: [{ url: firstPhoto.url, width: 1200, height: 630, alt: `${farmer.name}'s farm` }] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      ...(firstPhoto?.url ? { images: [firstPhoto.url] } : {}),
    },
  }
}

export default async function FarmerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  const { data: farmer } = await supabase
    .from('farmers')
    .select(FARMER_PUBLIC_COLUMNS)
    .eq('slug', slug)
    .eq('active', true)
    .single()

  if (!farmer) {
    // An old link (a printed QR code, a WhatsApp message): on to today's page.
    const now = await currentSlugFor(slug)
    if (now) redirect(`/farmer/${now}`)
    notFound()
  }

  // A rough farm point (~5 km grid, never the exact farm) for the buyer's
  // "transport to you" on each produce (src/lib/farmArea.ts, 2026-11-05).
  const farmArea = (await farmAreas([(farmer as { id: string }).id]))[(farmer as { id: string }).id] ?? null

  // Extra links ("+ Add another link"), the English / Telugu copies of the story
  // (2026-12-05) and the farm size tapped at registration (2027-01-02), read on
  // their own and best-effort: these columns only exist once
  // scripts/farmer-other-links-migration.sql, farmer-translations-migration.sql
  // and seller-signup-migration.sql have run, and a missing column must never
  // take the whole farmer page down.
  const { result: { data: extraLinks } } = await dropMissingColumns(['other_links', 'translations', 'farm_size_range'], (cols) =>
    supabase.from('farmers').select(['id', ...cols].join(', ')).eq('id', farmer.id).maybeSingle())
  const farmSizeRange = (extraLinks as { farm_size_range?: string | null } | null)?.farm_size_range ?? null
  const farmerTranslations = (extraLinks as { translations?: unknown } | null)?.translations ?? null

  const { data: allProduce } = await supabase
    .from('produce_listings')
    .select('*')
    .eq('farmer_id', farmer.id)
    .order('created_at', { ascending: false })
  // An aggregator without a live Selling plan keeps the page but shows no
  // produce to buyers (src/lib/sellerVisibility.ts). Read on its own so the
  // public column list stays as it is.
  const isAggregator = (farmer as { account_type?: string | null }).account_type === 'aggregator'
  const { data: vis, error: visErr } = isAggregator
    ? await supabase.from('farmers').select('account_type, selling_until').eq('id', farmer.id).maybeSingle()
    : { data: null, error: null }
  // A read error (the column not there yet) hides nothing: the old behaviour.
  const shopOpen = !isAggregator || !!visErr || sellerOpen(vis as SellerVis | null)
  // The public farmer page is for household buyers: no wholesale-only produce,
  // and no wholesale price on a "both" one (src/lib/wholesaleVisibility.ts).
  const produce = shopOpen ? retailRows(allProduce) : []

  const { data: reviews } = await supabase
    .from('reviews')
    // Explicit columns, NOT select('*'): reviewer_phone is PII the browser must
    // not read, so the anon role holds column-level GRANTs here. `select *`
    // expands to every column and would fail the whole query with 42501.
    .select('id, farmer_id, produce_listing_id, reviewer_name, reviewer_location, star_rating, review_text, produce_ordered, created_at, approved')
    .eq('farmer_id', farmer.id)
    .eq('approved', true)
    .order('created_at', { ascending: false })

  // Verified per-order buyer feedback (the ⭐ button consumers tap on their
  // orders) lives in produce_reviews, tied to a listing. Only feedback on a
  // completed order is approved/public. Surface it on the farmer's profile too —
  // tagged with the produce it was about — so consumer feedback isn't invisible
  // here, and fold it into the same Reviews tab + star average as written reviews.
  const { data: produceReviews } = await supabase
    .from('produce_reviews')
    .select('id, reviewer_name, star_rating, review_text, created_at, produce_listing_id')
    .eq('farmer_id', farmer.id)
    .eq('approved', true)
    .order('created_at', { ascending: false })

  // Resolve the produce names with a separate query rather than a PostgREST
  // embedded join (produce_reviews → produce_listings). That relationship isn't
  // in the schema cache, so embedding it made the whole produce_reviews query
  // error out and return null — which silently hid ALL verified buyer feedback
  // from the profile (showing "No reviews yet" and a 0 rating even when approved
  // reviews existed).
  const listingIds = [
    ...new Set((produceReviews ?? []).map((r) => r.produce_listing_id).filter(Boolean) as string[]),
  ]
  const { data: listingNames } = listingIds.length
    ? await supabase.from('produce_listings').select('id, name').in('id', listingIds)
    : { data: [] as { id: string; name: string }[] }
  const nameById = new Map((listingNames ?? []).map((l) => [l.id, l.name]))

  const mappedProduceReviews = (produceReviews ?? []).map((r) => ({
    id: r.id,
    reviewer_name: r.reviewer_name,
    star_rating: r.star_rating,
    review_text: r.review_text,
    produce_ordered: r.produce_listing_id ? nameById.get(r.produce_listing_id) ?? null : null,
    created_at: r.created_at,
    from_order: true,
  }))

  // Both sources, newest first — one combined list for the Reviews tab.
  const allReviews = [...(reviews ?? []), ...mappedProduceReviews].sort(
    (a, b) => new Date(b.created_at as string).getTime() - new Date(a.created_at as string).getTime(),
  )

  // Per-listing rating summary so the Produce tab can show each produce's own
  // verified buyer feedback (avg stars, count, latest snippet) on its card —
  // produceReviews is already ordered newest-first, so the first hit per listing
  // is the latest review.
  const reviewAcc = new Map<string, { sum: number; count: number; latest: { name: string; text: string | null; stars: number } | null }>()
  for (const r of produceReviews ?? []) {
    if (!r.produce_listing_id) continue
    const cur = reviewAcc.get(r.produce_listing_id) ?? { sum: 0, count: 0, latest: null }
    cur.sum += (r.star_rating as number) ?? 0
    cur.count += 1
    if (!cur.latest) cur.latest = { name: r.reviewer_name, text: r.review_text, stars: (r.star_rating as number) ?? 0 }
    reviewAcc.set(r.produce_listing_id, cur)
  }
  const produceReviewSummary: Record<string, { avg: number; count: number; latest: { name: string; text: string | null; stars: number } | null }> = {}
  reviewAcc.forEach((v, k) => {
    produceReviewSummary[k] = { avg: Math.round((v.sum / v.count) * 10) / 10, count: v.count, latest: v.latest }
  })

  // Star rating shown in the trust strip reflects all real feedback (written
  // reviews + verified order feedback). Falls back to the stored value if there
  // are no reviews yet.
  const ratingAvg =
    allReviews.length > 0
      ? Math.round(
          (allReviews.reduce((sum, r) => sum + ((r.star_rating as number) ?? 0), 0) / allReviews.length) * 10,
        ) / 10
      : (farmer.rating_avg ?? 0)

  const { data: media } = await supabase
    .from('media')
    .select('*')
    .eq('farmer_id', farmer.id)
    .order('sort_order', { ascending: true })

  // Real "Buyers" stat — distinct consumers who ordered from this farmer.
  // farmers.buyer_count is never maintained (always 0); orders are RLS-locked,
  // so we read it through the farmer_buyer_count SECURITY DEFINER function.
  const { data: buyerCount } = await supabase.rpc('farmer_buyer_count', { p_farmer_id: farmer.id })
  const realBuyerCount = typeof buyerCount === 'number' ? buyerCount : (farmer.buyer_count ?? 0)

  // Follower count (best-effort: 0 if the farmer_follows table isn't present
  // yet). The client refines it live + reflects this consumer's own state.
  const { count: followerCount } = await supabase
    .from('farmer_follows')
    .select('id', { count: 'exact', head: true })
    .eq('farmer_id', farmer.id)

  return (
    <main className="min-h-screen bg-gg-surface pb-24">
      <TopNav regionSlug={farmer.region_slug} />
      <FarmCover
        farmer={{ ...farmer, other_links: (extraLinks as { other_links?: unknown } | null)?.other_links ?? null }}
        initialFollowers={followerCount ?? 0}
      />
      {/* Count only live listings — a produce the farmer has suspended (or that
          is still "coming soon") must not inflate the public "Produce now" stat. */}
      <TrustStrip
        farmer={{ ...farmer, rating_avg: ratingAvg, buyer_count: realBuyerCount }}
        produceCount={(produce ?? []).filter((p) => (p as { status?: string }).status === 'available').length}
      />
      <Suspense fallback={null}>
        <TabSection
          farmer={{ ...farmer, area: farmArea, translations: farmerTranslations, farm_size_range: farmSizeRange }}
          produce={produce ?? []}
          reviews={allReviews}
          produceReviews={produceReviewSummary}
          media={media ?? []}
        />
      </Suspense>
      <CartFab />
    </main>
  )
}
