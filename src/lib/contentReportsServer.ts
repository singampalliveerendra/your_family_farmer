import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReportTarget } from '@/lib/contentReports'
import { refreshFarmRating, refreshListingRating } from '@/lib/ratings'

/* The database half of "Report": what a report is about, looked up live, and
 * what a moderator can do about it. */

export type TargetInfo = {
  farmer_id: string | null
  region_slug: string | null
  /** Product name, seller name, or who wrote the review. */
  title: string
  /** The review's words. */
  text: string | null
  stars: number | null
  seller: string | null
  /** The page a moderator can open to look at it. */
  href: string | null
  /** Can buyers see it now? null for a seller (closed from Farmer onboarding). */
  visible: boolean | null
}

type FarmerLite = { id: string; name: string | null; slug: string | null; region_slug: string | null }
type Review = { id: string; farmer_id: string | null; produce_listing_id?: string | null; reviewer_name: string | null; review_text: string | null; star_rating: number; approved: boolean | null }

const REVIEW_COLUMNS: Record<'farm_review' | 'product_review', { table: string; columns: string }> = {
  farm_review: { table: 'reviews', columns: 'id, farmer_id, reviewer_name, review_text, star_rating, approved' },
  product_review: { table: 'produce_reviews', columns: 'id, farmer_id, produce_listing_id, reviewer_name, review_text, star_rating, approved' },
}

/** Look up several reported things of one kind. Missing ones are left out. */
export async function loadTargets(supabase: SupabaseClient, type: ReportTarget, ids: string[]): Promise<Map<string, TargetInfo>> {
  const out = new Map<string, TargetInfo>()
  if (ids.length === 0) return out

  const farmers = async (fids: Array<string | null>) => {
    const want = [...new Set(fids.filter((x): x is string => !!x))]
    if (want.length === 0) return new Map<string, FarmerLite>()
    const { data, error } = await supabase.from('farmers').select('id, name, slug, region_slug').in('id', want)
    if (error) throw new Error(error.message)
    return new Map(((data ?? []) as FarmerLite[]).map((f) => [f.id, f]))
  }

  if (type === 'seller') {
    for (const f of (await farmers(ids)).values()) {
      out.set(f.id, { farmer_id: f.id, region_slug: f.region_slug, title: f.name ?? '', text: null, stars: null, seller: f.name, href: f.slug ? `/farmer/${f.slug}` : null, visible: null })
    }
    return out
  }

  if (type === 'product') {
    const { data, error } = await supabase.from('produce_listings').select('id, farmer_id, name, description, status').in('id', ids)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as Array<{ id: string; farmer_id: string | null; name: string | null; description: string | null; status: string | null }>
    const by = await farmers(rows.map((r) => r.farmer_id))
    for (const r of rows) {
      const f = r.farmer_id ? by.get(r.farmer_id) : undefined
      out.set(r.id, {
        farmer_id: r.farmer_id, region_slug: f?.region_slug ?? null, title: r.name ?? '', text: r.description, stars: null,
        seller: f?.name ?? null, href: `/consumer/produce/${r.id}`, visible: r.status !== 'suspended' && r.status !== 'rejected',
      })
    }
    return out
  }

  const { table, columns } = REVIEW_COLUMNS[type]
  const { data, error } = await supabase.from(table).select(columns).in('id', ids)
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as unknown as Review[]
  const by = await farmers(rows.map((r) => r.farmer_id))
  for (const r of rows) {
    const f = r.farmer_id ? by.get(r.farmer_id) : undefined
    out.set(r.id, {
      farmer_id: r.farmer_id, region_slug: f?.region_slug ?? null, title: r.reviewer_name ?? '', text: r.review_text, stars: r.star_rating,
      seller: f?.name ?? null, href: f?.slug ? `/farmer/${f.slug}?tab=reviews` : null, visible: r.approved === true,
    })
  }
  return out
}

/** Hide a product or review from buyers, or show a review again. A product goes
 *  back on the shelf from the Listings page, where its plan is checked too. */
export async function setTargetVisible(supabase: SupabaseClient, type: Exclude<ReportTarget, 'seller'>, id: string, visible: boolean): Promise<string | null> {
  if (type === 'product') {
    if (visible) return 'Put a product back from the Listings page.'
    const { error } = await supabase.from('produce_listings').update({ status: 'suspended', rejection_reason: null }).eq('id', id)
    return error?.message ?? null
  }
  const { table, columns } = REVIEW_COLUMNS[type]
  const { data, error } = await supabase.from(table).update({ approved: visible }).eq('id', id).select(columns).maybeSingle()
  if (error) return error.message
  const r = data as unknown as Review | null
  if (!r) return 'This review no longer exists.'
  // The star average counts only the reviews buyers can see.
  if (type === 'farm_review') { if (r.farmer_id) await refreshFarmRating(supabase, r.farmer_id) }
  else if (r.produce_listing_id) await refreshListingRating(supabase, r.produce_listing_id)
  return null
}
