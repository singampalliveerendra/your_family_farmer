import { supabase } from '@/lib/supabase'
import { retailRows } from '@/lib/wholesaleVisibility'
import { readWithSellingUntil, sellerOpen } from '@/lib/sellerVisibility'
import { NextRequest, NextResponse } from 'next/server'
import { farmAreas } from '@/lib/farmArea'
import { purchaseCountsFor } from '@/lib/purchaseCounts'
import { CONSUMER_VISIBLE_STATUSES } from '@/lib/produceStatus'
import { matchesProduceQuery } from '@/lib/produceSearch'
import { inCategory, shownCategory } from '@/lib/produceCategory'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q') ?? ''
  const method = searchParams.get('method') ?? ''
  const category = searchParams.get('category') ?? ''

  const { data: produce } = await supabase
    .from('produce_listings')
    // Sold-out produce still answers "does this farmer grow tomatoes?", so it
    // stays searchable and renders greyed rather than vanishing from results.
    .select('*')
    .in('status', CONSUMER_VISIBLE_STATUSES)
    .order('created_at', { ascending: false })

  // Household buyers only — wholesale-only produce is never a search result.
  let filtered = retailRows(produce)

  // Bilingual: each listing is indexed under its English AND Telugu names, so
  // ?q=టమాటా finds a listing stored as "Tomato" (and ?q=tomato finds "టమాటా").
  if (q) filtered = filtered.filter((p) => matchesProduceQuery(p, q))

  if (method && method !== 'all') {
    filtered = filtered.filter((p) =>
      p.method?.toLowerCase().includes(method.toLowerCase())
    )
  }

  if (category && category !== 'all') {
    // The seller's own category first, else guessed from the crop's name. The
    // Android app has no Oils & Ghee filter, so its "Other" keeps them.
    filtered = filtered.filter((p) => inCategory(p, category) || (category === 'other' && shownCategory(p) === 'oils'))
  }

  if (!filtered.length) return NextResponse.json([])

  const farmerIds = [...new Set(filtered.map((p) => p.farmer_id))]

  const { data: farmers, checked } = await readWithSellingUntil((withVis) => (supabase
    .from('farmers')
    // No phone, pickup-point phones or exact location: since the security fix
    // (2026-11-04) those are not public. Distance uses the village instead.
    .select(withVis ? 'id, name, village, slug, method, pickup_locations, pickup_slots, account_type, selling_until' : 'id, name, village, slug, method, pickup_locations, pickup_slots, account_type')
    .in('id', farmerIds)
    .eq('active', true)) as unknown as PromiseLike<{ data: Array<{ id: string; account_type?: string | null; selling_until?: string | null } & Record<string, unknown>> | null; error: { message: string } | null }>)

  // A rough farm point (~1 km grid, never the exact farm) for the buyer's
  // distance and "delivers here?" — src/lib/farmArea.ts (2026-11-05).
  const areas = await farmAreas((farmers ?? []).map((f) => f.id as string))
  // An aggregator without a live Selling plan is not shown to buyers
  // (src/lib/sellerVisibility.ts); selling_until itself is not sent on.
  const now = new Date()
  const farmerMap = Object.fromEntries((farmers ?? [])
    .filter((f) => !checked || sellerOpen(f, now))
    .map(({ selling_until: _s, ...f }) => [f.id, { ...f, area: areas[f.id as string] ?? null }]))

  const result = filtered
    .map((p) => ({ ...p, farmer: farmerMap[p.farmer_id] ?? null }))
    .filter((p) => p.farmer !== null)

  // Popularity count so the "sort by Purchases" option works while searching too.
  const counts = await purchaseCountsFor(result.map((p) => p.id as string))
  const withCounts = result.map((p) => ({ ...p, purchase_count: counts[p.id as string] ?? 0 }))

  return NextResponse.json(withCounts)
}
