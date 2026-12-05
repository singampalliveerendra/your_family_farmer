import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { CONSUMER_VISIBLE_STATUSES } from '@/lib/produceStatus'
import { pickGrowText } from '@/lib/farmersTab'
import { isMissingColumnError } from '@/lib/missingColumn'
import { translationFor } from '@/lib/textTranslations'
import { sweepFarmersAfterResponse } from '@/lib/translateAfterSave'
import { closedSellerIds } from '@/lib/sellerVisibility'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET — the buyer's Farmers tab: every active farmer with their follower and
// live-listing counts. The same for every visitor, so Vercel's CDN serves it
// for a minute from one run. Who THIS buyer follows is personal and comes from
// /api/consumer/follows instead — mixing it in here would make the response
// uncacheable (or worse, cache one buyer's follows for everyone).
// Explicit columns only: `farmers` carries the password hash and bank details,
// and this response is public.
const LIST_CACHE = 'public, s-maxage=60, stale-while-revalidate=300'

export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  // No exact lat / lng in this public answer (security fix, 2026-11-04): the
  // distance falls back to the village, which is all a buyer needs.
  // + English / Telugu copies of the story (farmer-translations-migration.sql);
  // a database without that column is read without it.
  const FARMER_COLS = 'id, slug, name, village, district, photo_url, account_type, rating_avg, location_name, story_quote, how_we_aggregate'
  const readFarmers = (cols: string) => supabase.from('farmers').select(cols).eq('active', true).not('slug', 'is', null)
  let { data: farmerData, error } = await readFarmers(`${FARMER_COLS}, translations`)
  if (error && isMissingColumnError(error.message, 'translations')) ({ data: farmerData, error } = await readFarmers(FARMER_COLS))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const farmers = (farmerData ?? []) as unknown as Array<Record<string, unknown> & { id: string; account_type?: string | null }>

  const ids = farmers.map((f) => f.id)
  const readListings = (cols: string) =>
    supabase.from('produce_listings').select(cols).in('farmer_id', ids).in('status', [...CONSUMER_VISIBLE_STATUSES]).order('created_at', { ascending: false })

  // Best-effort counts: a missing table or a failed read leaves them at 0.
  const [followsRes, listingsRes] = await Promise.all([
    ids.length ? supabase.from('farmer_follows').select('farmer_id').in('farmer_id', ids) : Promise.resolve({ data: [] }),
    ids.length
      ? readListings('farmer_id, how_we_grow, translations, created_at').then((res) =>
          res.error && isMissingColumnError(res.error.message, 'translations') ? readListings('farmer_id, how_we_grow, created_at') : res)
      : Promise.resolve({ data: [] }),
  ])

  const tally = (rows: Array<{ farmer_id: string }> | null | undefined) => {
    const m = new Map<string, number>()
    for (const r of rows ?? []) m.set(r.farmer_id, (m.get(r.farmer_id) ?? 0) + 1)
    return m
  }
  const followers = tally(followsRes.data as Array<{ farmer_id: string }> | null)
  const listings = tally(listingsRes.data as Array<{ farmer_id: string }> | null)
  // Household buyers don't see wholesale-only produce, so it isn't counted.
  // On a server without the column this read errors and nothing is taken off —
  // correct, since no produce can be wholesale-only there.
  if (ids.length) {
    const { data: wsOnly } = await supabase
      .from('produce_listings')
      .select('farmer_id')
      .in('farmer_id', ids)
      .in('status', [...CONSUMER_VISIBLE_STATUSES])
      .eq('sale_mode', 'wholesale')
    for (const [fid, n] of tally(wsOnly as Array<{ farmer_id: string }> | null)) {
      listings.set(fid, Math.max(0, (listings.get(fid) ?? 0) - n))
    }
  }

  // An aggregator without a live Selling plan shows no produce to buyers
  // (src/lib/sellerVisibility.ts), so none is counted for them.
  const closed = ids.length ? await closedSellerIds(supabase) : new Set<string>()
  for (const fid of closed) listings.delete(fid)

  // "How we grow" is written per produce; newest wins (rows come newest first).
  // Each text travels with its English / Telugu copy (when one matches it).
  const growByFarmer = new Map<string, { text: string; copy: ReturnType<typeof translationFor> }>()
  for (const r of (listingsRes.data ?? []) as unknown as Array<{ farmer_id: string; how_we_grow?: string | null; translations?: unknown }>) {
    const text = r.how_we_grow?.trim()
    if (text && !growByFarmer.has(r.farmer_id)) growByFarmer.set(r.farmer_id, { text, copy: translationFor(r.translations, 'how_we_grow', text) })
  }

  // Farm stories with no copy yet are translated a few at a time after this
  // answer goes out (the backfill; nothing to run by hand).
  sweepFarmersAfterResponse(farmers)

  return NextResponse.json({
    farmers: farmers.map(({ story_quote, how_we_aggregate, translations, ...f }) => ({
      ...f,
      follower_count: followers.get(f.id) ?? 0,
      listing_count: listings.get(f.id) ?? 0,
      ...pickGrowText({
        produce: growByFarmer.get(f.id)?.text,
        produceCopy: growByFarmer.get(f.id)?.copy,
        story: story_quote as string | null,
        storyCopy: translationFor(translations, 'story_quote', story_quote as string | null),
        aggregate: how_we_aggregate as string | null,
        aggregateCopy: translationFor(translations, 'how_we_aggregate', how_we_aggregate as string | null),
        isAggregator: f.account_type === 'aggregator',
      }),
    })),
  }, { headers: { 'Cache-Control': LIST_CACHE } })
}
