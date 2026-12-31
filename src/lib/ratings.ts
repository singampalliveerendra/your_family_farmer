import type { SupabaseClient } from '@supabase/supabase-js'

/* The star averages kept on a product and on a farm. Recomputed whenever a
 * public review appears, is hidden by a moderator or is shown again. */

const average = (rows: Array<{ star_rating: number }>): number | null =>
  rows.length ? Math.round((rows.reduce((s, r) => s + r.star_rating, 0) / rows.length) * 10) / 10 : null

export async function refreshListingRating(supabase: SupabaseClient, listingId: string): Promise<void> {
  const { data, error } = await supabase
    .from('produce_reviews').select('star_rating').eq('produce_listing_id', listingId).eq('approved', true)
  if (error) return
  const rows = (data ?? []) as Array<{ star_rating: number }>
  await supabase.from('produce_listings').update({ rating_avg: average(rows), review_count: rows.length }).eq('id', listingId)
}

export async function refreshFarmRating(supabase: SupabaseClient, farmerId: string): Promise<void> {
  const { data, error } = await supabase
    .from('reviews').select('star_rating').eq('farmer_id', farmerId).eq('approved', true)
  if (error) return
  const rows = (data ?? []) as Array<{ star_rating: number }>
  await supabase.from('farmers').update({ rating_avg: average(rows), buyer_count: rows.length }).eq('id', farmerId)
}
