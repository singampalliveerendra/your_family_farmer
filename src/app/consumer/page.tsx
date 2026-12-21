'use client'

import { cartCargoFields } from '@/lib/courierOptions'
import { cartPackFields, packPriceTag } from '@/lib/packPricing'
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, startTransition } from 'react'
import Link from 'next/link'
import GlobalNav from '@/components/consumer/GlobalNav'
import { CartFab, useCart, EditableQty } from '@/components/consumer/Cart'
import { canDeliver, normalizeDeliveryMode } from '@/lib/fulfillment'
import RoleGateModal from '@/components/consumer/RoleGateModal'
import ProduceReviewsModal from '@/components/consumer/ProduceReviewsModal'
import ShareButton from '@/components/consumer/ShareButton'
import { coverImageUrl } from '@/lib/productShare'
import { UpcomingHarvestsTable } from '@/components/consumer/FreshHarvestsTable'
import HarvestSlider from '@/components/consumer/HarvestSlider'
import { pickHarvestSlides } from '@/lib/harvestSlides'
import { supabase } from '@/lib/supabase'
import { METHOD_SHORT, CATEGORY_LABEL, CATEGORY_ICON } from '@/lib/produceLabels'
import { haversineKm, nearestTown, nearestPlace, formatDistance, farmerCoords, townByName } from '@/lib/location'
import { reachFor, type Buyer, type Reachability } from '@/lib/retailReach'
import { todayInIndia, isPastDate } from '@/lib/date'
import LocationSearch from '@/components/LocationSearch'
import { DEFAULT_FEED_LOCATION_FILTER, FEED_LOCATION_FILTERS, FEED_LOCATION_LABELS, loadFeedLocationFilter, passesLocationFilter, saveFeedLocationFilter, sessionStore, type FeedLocationFilter } from '@/lib/feedLocation'
import { matchesProduceQuery, matchesCategoryKeywords } from '@/lib/produceSearch'
import { normalizeStep, stepUp, stepDown, formatQty } from '@/lib/saleStep'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { useLang } from '@/lib/LanguageContext'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { harvestClock } from '@/lib/harvest'
import { isSoldOutListing, splitFeed } from '@/lib/produceStatus'
import { formatHarvestDate, nextHarvestDate } from '@/lib/harvestSchedule'
import PreorderConfirm from '@/components/consumer/PreorderConfirm'
import { normalizePickupSchedule } from '@/lib/pickup-slots'
import ProduceTile, { METHOD_PILL, PRODUCE_BG, DEFAULT_PRODUCE_BG, PRODUCE_GRID_CLASS, ProduceSearchBox, type TileChip } from '@/components/produce/ProduceTile'
import { FEED_PAGE_SIZE, FEED_PREFETCH_MARGIN, nextVisibleCount, nextBatchCoverUrls } from '@/lib/feedPaging'
import { readFeedSnapshot, saveFeedSnapshot, updateFeedSnapshot, pickAnchor, scrollDeltaFor, snapshotIsStale, feedViewKey, type FeedAnchor } from '@/lib/feedRestore'

const DEFAULT_REGION = 'tadepalligudem'

// Which region's farmers should see a demand intent.
//
// The consumer's saved location is free text, so slugging it directly minted
// regions that no farmer belongs to ("gajuwaka") and the intent became invisible
// to everyone. Resolve it against the known towns instead, and fall back to the
// default region when it doesn't match one — better that a real farmer sees the
// request than that it vanishes.
function intentRegionSlug(): string {
  const saved = typeof localStorage === 'undefined'
    ? null
    : localStorage.getItem('yff_consumer_location_name')
  const town = townByName(saved)
  return town ? town.name.toLowerCase().replace(/\s+/g, '') : DEFAULT_REGION
}

type Farmer = {
  id: string
  name: string
  village: string
  slug: string
  /** Not in the public feed since the security fix (2026-11-04) — never relied on. */
  phone?: string | null
  method: string
  pickup_locations?: string[] | null
  pickup_slots?: unknown
  lat?: number | null
  lng?: number | null
  /** Rough farm point from the server (~5 km grid; never the exact farm). */
  area?: { lat: number; lng: number; approximate: boolean } | null
  // 'aggregator' → this seller resells other farmers' produce. Absent on rows
  // fetched before the column existed, so treat anything else as a farmer.
  account_type?: string | null
}

type ProduceListing = {
  // English + Telugu copies of name / variety (src/lib/textTranslations.ts).
  translations?: unknown
  id: string
  name: string
  variety?: string
  emoji?: string
  image_url?: string
  image_urls?: string[] | null
  method?: string
  category?: string | null
  description?: string | null
  status: string
  price_tier_1_price?: number
  price_tier_1_qty?: number
  /** Smallest sellable quantity, in this listing's unit. Null/absent = 1. */
  sale_step?: number | null
  /** Farmer-set fulfillment: 'pickup' | 'courier' | 'both' (src/lib/fulfillment.ts). */
  delivery_mode?: string | null
  // Local only / Transportable across AP & TG (2026-11-05).
  retail_reach?: string | null
  retail_transport_rates?: unknown
  delivery_radius_km?: number | null
  price_tier_2_price?: number
  price_tier_2_qty?: number
  price_tier_3_price?: number
  price_tier_3_qty?: number
  stock_qty?: number
  unit?: string
  available_to?: string
  rating_avg?: number | null
  review_count?: number | null
  // Non-cancelled/declined order count for this listing — powers "sort by
  // Purchases". Attached by /api/produce and /api/produce/search.
  purchase_count?: number | null
  farmer_id: string
  farmer?: Farmer
  // Shelf life set on the listing itself (produce Edit form) — used as the
  // fallback when the latest logged harvest doesn't carry its own.
  shelf_life_days?: number | null
  // Harvest date/time set on the listing itself (produce Edit form). Drives the
  // clock when no separate `harvests` row has been logged for this produce.
  harvest_date?: string | null
  // Latest harvest for this produce (template), attached client-side from the
  // `harvests` table — drives the "Harvested 2 hours ago" clock on the card.
  latest_harvested_at?: string | null
  latest_shelf_life_days?: number | null
  // Availability window + harvesting cadence (farmer's produce form). Read here
  // to tell a buyer WHEN the next pick is due once the current one has run out.
  availability_to?: string | null
  harvest_frequency?: string | null
  harvest_frequency_count?: number | null
}

// One logged harvest of a produce (template). The main grid shows a separate
// card per harvest — so 3 harvests of the same Banana are 3 cards, each with its
// own pick date/time, shelf life and stock — while inheriting everything else
// (photos, price, farmer, quality) from the produce_listing. Reads the
// `harvests` table (scripts/harvests-migration.sql).
type GridHarvest = {
  id: string
  harvested_at: string
  shelf_life_days: number | null
  stock_qty: number | null
  unit: string | null
  // Who actually grew this pick, when the seller is an aggregator. Null for a
  // farmer selling their own produce. Carried per-harvest rather than per-
  // listing because one aggregator's listing has a different source farmer on
  // every pick — which is exactly what must not get collapsed.
  source_farmer_name?: string | null
  source_farmer_village?: string | null
}

// A produce listing with its computed distance from the consumer.
type WithDist = ProduceListing & { distKm: number | null; distApprox: boolean; reach: Reachability }

// One grid tile. `harvest` present → a specific harvest of the produce (own
// date/shelf/stock, links to the harvest page); absent → the produce template
// (fallback when nothing has been logged). `sortAt` is the harvest date/time
// used by the "Freshest first" sort; `key` is the React/cart key.
// `soldOut` mirrors what the card will render, so the sort can sink sold-out
// tiles below the buyable ones without recomputing the rule in two places.
type DisplayCard = { item: WithDist; harvest?: GridHarvest; key: string; sortAt: number; soldOut: boolean }

// Keyword fallback for categorising older listings that don't have an explicit
// `category` set. Kept in sync with /api/produce/search so the client-side
// filter (below) matches what the server would have returned — but instantly,
// with no network round-trip.
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  vegetables: [
    'tomato', 'capsicum', 'brinjal', 'eggplant', 'bean', 'pea', 'pumpkin',
    'gourd', 'onion', 'potato', 'garlic', 'carrot', 'radish', 'cucumber',
    'okra', 'ladyfinger', 'drumstick', 'ridge gourd', 'bottle gourd', 'chilli',
    'pepper', 'bitter gourd', 'cluster bean', 'snake gourd',
  ],
  fruits: [
    'mango', 'banana', 'papaya', 'guava', 'pomegranate', 'orange', 'lime',
    'lemon', 'coconut', 'tamarind', 'jackfruit', 'sapota', 'fig', 'grapes',
    'watermelon', 'muskmelon', 'pineapple', 'custard apple',
  ],
  grains: [
    'rice', 'wheat', 'jowar', 'bajra', 'ragi', 'maize', 'corn', 'dal',
    'lentil', 'chickpea', 'groundnut', 'sesame', 'turmeric', 'ginger',
    'pulses', 'toor', 'moong', 'urad', 'chana',
  ],
  leafy: [
    'spinach', 'methi', 'fenugreek', 'coriander', 'mint', 'curry',
    'amaranth', 'sorrel', 'moringa', 'drumstick leaves', 'palak',
  ],
  spices: [
    'turmeric', 'ginger', 'chilli', 'pepper', 'cardamom', 'clove',
    'cinnamon', 'cumin', 'coriander seed', 'mustard', 'fenugreek seed',
    'tamarind', 'curry leaf', 'garlic', 'nutmeg', 'fennel', 'asafoetida',
  ],
}

// Order matters — this is the filter row, left to right. The labels themselves
// come from the shared map so this page and the two detail pages cannot drift.
const CATEGORIES = (['all', 'vegetables', 'fruits', 'grains', 'leafy', 'spices', 'other'] as const)
  .map((key) => ({ key, ...CATEGORY_LABEL[key] }))

// The three filter dropdowns under the categories (minimal redesign 2026-12-21).
const FILTER_SELECT = 'w-full min-w-0 truncate px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 focus:border-green-600 focus:outline-none'

// Method pill colours, emoji tints and the grid live in the shared tile
// (src/components/produce/ProduceTile.tsx), also used by the bulk market.

type FeedData = {
  available: ProduceListing[]
  comingSoon: ProduceListing[]
  harvestsByListing: Record<string, GridHarvest[]>
  farmerCount: number
}

export default function ConsumerPage() {
  const { L } = useLang()
  // Back from a product (or any page) within the same app session: start from
  // the snapshot — same cards, filters and spot — instead of the top
  // (src/lib/feedRestore.ts). Read once per mount; null on a fresh load or
  // refresh, so the server render and the first client render still agree.
  const [restored] = useState(() => readFeedSnapshot<FeedData>())
  const [available, setAvailable]     = useState<ProduceListing[]>(() => restored?.data.available ?? [])
  const [comingSoon, setComingSoon]   = useState<ProduceListing[]>(() => restored?.data.comingSoon ?? [])
  // All logged harvests per produce (listing id → harvests, newest first). Each
  // becomes its own card; the newest also drives the fallback clock. Best-effort
  // from the `harvests` table.
  const [harvestsByListing, setHarvestsByListing] = useState<Record<string, GridHarvest[]>>(() => restored?.data.harvestsByListing ?? {})
  const [search, setSearch]           = useState(() => restored?.filters.search ?? '')
  const [method, setMethod]           = useState(() => restored?.filters.method ?? 'all')
  const [category, setCategory]       = useState(() => restored?.filters.category ?? 'all')
  // Harvest-list sort + farmer filter (Trello: sort/filter the harvests list).
  const [sortBy, setSortBy]           = useState<'fresh' | 'rating' | 'purchases'>(() => restored?.filters.sortBy ?? 'fresh')
  const [farmerFilter, setFarmerFilter] = useState(() => restored?.filters.farmerFilter ?? 'all')
  const [loading, setLoading]         = useState(!restored)
  const [farmerCount, setFarmerCount] = useState(() => restored?.data.farmerCount ?? 0)

  // Consumer location
  const [consumerLat, setConsumerLat]           = useState<number | null>(() => restored?.consumerLat ?? null)
  const [consumerLng, setConsumerLng]           = useState<number | null>(() => restored?.consumerLng ?? null)
  const [consumerLocationName, setConsumerLocationName] = useState(() => restored?.consumerLocationName ?? '')
  const [showLocationSheet, setShowLocationSheet]       = useState(false)
  // Local · Far Away · All (client 2026-11-13, replacing "Delivers to me" and
  // the 5 / 10 / 25 km chips). Default Local: the point of the app is buying
  // from a farmer near you. Only bites once a location is set — without one
  // the feed shows everything (src/lib/feedLocation.ts).
  const [distanceFilter, setDistanceFilterState]        = useState<FeedLocationFilter>(
    // On a restore there is no server render to match, so read it straight away.
    () => (restored ? loadFeedLocationFilter(sessionStore()) : DEFAULT_FEED_LOCATION_FILTER),
  )
  // The buyer's pick sticks until the app is closed (sessionStorage). Read
  // after mount so the server render and the first client render agree.
  useEffect(() => {
    const saved = loadFeedLocationFilter(sessionStore())
    if (saved !== DEFAULT_FEED_LOCATION_FILTER) setDistanceFilterState(saved)
  }, [])
  const setDistanceFilter = useCallback((f: FeedLocationFilter) => {
    setDistanceFilterState(f)
    saveFeedLocationFilter(sessionStore(), f)
  }, [])

  // When the feed was last fetched, so tab-focus refetches can be skipped if
  // the data is still fresh (flicking between apps used to refetch every time).
  const lastFetchAt = useRef(restored?.fetchedAt ?? 0)

  const fetchData = useCallback(async (silent = false) => {
    lastFetchAt.current = Date.now()
    if (!silent) setLoading(true)
    try {
      // One request for both shelves (?status=feed), split here — it used to be
      // two requests, i.e. two server runs, on every open of the home page.
      const res = await fetch('/api/produce?status=feed', { cache: 'no-store' })
      const feed: ProduceListing[] = await res.json().catch(() => [])
      const { available: avArr, comingSoon: csArr } = splitFeed(Array.isArray(feed) ? feed : [])
      setAvailable(avArr)
      setComingSoon(csArr)
      setFarmerCount(new Set(avArr.map((p) => p.farmer_id)).size)

      // Every harvest per produce, newest first — NOT just the recent ones. The
      // HARVEST_CARD_WINDOW below still decides which get their own card, but the
      // full list is what feeds each card's "Harvested N ago" clock. Filtering by
      // date here instead meant a produce whose last pick was 3 weeks ago showed
      // no harvest date at all, even though the date was known: the clock is a
      // fact about the crop, not a freshness gate.
      // Best-effort: a missing `harvests` table (migration not applied) just
      // leaves the map empty, so the grid falls back to one card per produce.
      try {
        // source_farmer is embedded, not joined client-side: the grid must be
        // able to name the grower on the card, and a second round-trip per
        // harvest is not affordable on 4G.
        const { data: hs } = await supabase
          .from('harvests')
          .select('id, produce_listing_id, harvested_at, shelf_life_days, stock_qty, unit, source_farmer:source_farmers(name, village)')
          .eq('paused', false)
          .order('harvested_at', { ascending: false })
          .limit(500)
        const map: Record<string, GridHarvest[]> = {}
        type HarvestRow = GridHarvest & {
          produce_listing_id: string
          source_farmer?: { name?: string | null; village?: string | null } | null
        }
        for (const h of (hs ?? []) as unknown as HarvestRow[]) {
          ;(map[h.produce_listing_id] ??= []).push({
            id: h.id,
            harvested_at: h.harvested_at,
            shelf_life_days: h.shelf_life_days ?? null,
            stock_qty: h.stock_qty ?? null,
            unit: h.unit ?? null,
            source_farmer_name: h.source_farmer?.name ?? null,
            source_farmer_village: h.source_farmer?.village ?? null,
          })
        }
        setHarvestsByListing(map)
      } catch { /* harvests table not present yet */ }
    } catch { /* silent */ }
    if (!silent) setLoading(false)
  }, [])

  useEffect(() => {
    // A restored feed is drawn already: refresh it quietly, and only if stale.
    if (!restored) fetchData()
    else if (snapshotIsStale(restored.fetchedAt, Date.now())) fetchData(true)
    // Background refreshes — no skeleton flash
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchAt.current > 30_000) fetchData(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    // Debounce: a burst of listing writes (e.g. a moderator editing several
    // rows back to back) should trigger one refetch, not one per row change.
    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleRefetch = () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      // Random spread so every open tab doesn't hit the API in the same
      // instant; staggered requests land on the CDN-cached copy instead.
      debounceTimer = setTimeout(() => fetchData(true), 2000 + Math.random() * 3000)
    }
    const channel = supabase
      .channel('produce_listings_consumer')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'produce_listings' }, scheduleRefetch)
      .subscribe()
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      if (debounceTimer) clearTimeout(debounceTimer)
      supabase.removeChannel(channel)
    }
  }, [fetchData, restored])

  // Search/method/category filtering, done entirely client-side over the
  // already-loaded `available` list. Everything needed (name, variety,
  // description, method, category) comes back from /api/produce, so switching
  // categories is instant — no debounce, no network round-trip, no stale flash
  // of the previous category while a request is in flight.
  const filtered = useMemo<ProduceListing[]>(() => {
    let items = available
    const q = search.trim()
    // matchesProduceQuery indexes each listing under BOTH languages, so a
    // Telugu query finds an English-named crop and vice versa.
    if (q) items = items.filter((p) => matchesProduceQuery(p, q))
    if (method !== 'all') {
      items = items.filter((p) => p.method?.toLowerCase().includes(method.toLowerCase()))
    }
    if (category !== 'all') {
      const keywords = CATEGORY_KEYWORDS[category] ?? []
      items = items.filter((p) =>
        p.category ? p.category === category : matchesCategoryKeywords(p, keywords)
      )
    }
    return items
  }, [available, search, method, category])

  // Load consumer location from localStorage
  useEffect(() => {
    const lat  = localStorage.getItem('yff_consumer_lat')
    const lng  = localStorage.getItem('yff_consumer_lng')
    const name = localStorage.getItem('yff_consumer_location_name')
    if (lat && lng) {
      setConsumerLat(Number(lat))
      setConsumerLng(Number(lng))
      setConsumerLocationName(name ?? '')
    } else if (!localStorage.getItem('yff_location_prompted')) {
      setShowLocationSheet(true)
    }
  }, [])

  const saveConsumerLocation = useCallback((lat: number, lng: number, name: string) => {
    setConsumerLat(lat)
    setConsumerLng(lng)
    setConsumerLocationName(name)
    localStorage.setItem('yff_consumer_lat', String(lat))
    localStorage.setItem('yff_consumer_lng', String(lng))
    localStorage.setItem('yff_consumer_location_name', name)
    localStorage.setItem('yff_location_prompted', '1')
    setShowLocationSheet(false)
  }, [])

  // Farmers present in the current harvest list → the "Filter by farmer" options.
  const farmerOptions = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of available) {
      if (p.farmer_id && p.farmer?.name) m.set(p.farmer_id, p.farmer.name)
    }
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [available])

  // The buyer for "delivers to me": their point and state (AP / TG) from the
  // nearest place in the AP + TG list (src/lib/location.ts).
  const buyer = useMemo<Buyer>(() => (consumerLat && consumerLng
    ? { lat: consumerLat, lng: consumerLng, state: nearestPlace(consumerLat, consumerLng).state }
    : null), [consumerLat, consumerLng])

  // The photo slider at the top (2026-12-18): picks from today/yesterday by
  // farmers LOCAL to this buyer, else the most-bought produce that reaches them
  // (src/lib/harvestSlides.ts). Built from the whole feed, not the search/filter
  // result, so typing in the search box doesn't reshuffle it.
  const harvestSlides = useMemo(() => pickHarvestSlides({
    items: available,
    harvestsByListing,
    reachOf: (item) => reachFor(item, item.farmer ? (item.farmer.area ?? farmerCoords(item.farmer)) : null, buyer).kind,
  }), [available, harvestsByListing, buyer])

  // Filter (farmer + distance), expand each produce into one card PER harvest,
  // then sort (harvest date / rating / purchases).
  const displayItems = useMemo<DisplayCard[]>(() => {
    let items: WithDist[] = filtered.map((item) => {
      let distKm: number | null = null
      let distApprox = false
      const coords = item.farmer ? (item.farmer.area ?? farmerCoords(item.farmer)) : null
      if (consumerLat && consumerLng && coords) {
        distKm = haversineKm(consumerLat, consumerLng, coords.lat, coords.lng)
        distApprox = coords.approximate
      }
      const reach = reachFor(item, coords, buyer)
      const latest = (harvestsByListing[item.id] ?? [])[0]
      return {
        ...item,
        distKm,
        distApprox,
        reach,
        // Fallback clock (used only when this produce has NO logged harvest, so
        // it shows a single template card): the newest logged harvest, else the
        // harvest date/time set on the listing's Edit form.
        latest_harvested_at: latest?.harvested_at ?? item.harvest_date ?? item.latest_harvested_at ?? null,
        latest_shelf_life_days: latest?.shelf_life_days ?? item.latest_shelf_life_days ?? item.shelf_life_days ?? null,
      }
    })

    // Filter by farmer.
    if (farmerFilter !== 'all') items = items.filter((i) => i.farmer_id === farmerFilter)
    // Local / Far Away (a no-op until a location is set — reach is 'unknown').
    items = items.filter((i) => passesLocationFilter(i.reach, distanceFilter))

    const ts = (iso: string | null | undefined) => {
      const t = iso ? new Date(iso).getTime() : NaN
      return Number.isNaN(t) ? -Infinity : t
    }

    // Expand: a produce with logged harvests becomes one card per harvest that
    // still has stock (each its own product — own date, shelf, stock). A produce
    // with no logged pick at all falls back to a single template card, which
    // still carries the latest known harvest date in its clock (see
    // latest_harvested_at above).
    //
    // A pick's AGE deliberately does not decide this. It used to: harvests older
    // than 14 days collapsed back to one template card, and a template card
    // reads the LISTING's stock_qty — which nothing decrements when a harvest
    // sells out, since orders against a harvest decrement the harvest's own row.
    // So a farmer could zero a harvest and the grid would keep offering the crop
    // as "10 kg left" with a live Add button. Every pick on staging was 18–50
    // days old, so in practice NO card was a harvest card and the sold-out
    // treatment never appeared at all. Bounding tiles per crop is not worth
    // showing a number no one can buy.
    //
    // A spent pick does NOT get a tile of its own. One card per harvest is right
    // while the picks are things a buyer can choose between; once a pick is
    // ordered out, a second tile of the same crop reads as a second product that
    // happens to be unavailable — the buyer sees "Banana" twice, one greyed.
    // So: only picks with stock left get their own tile, and a produce whose
    // EVERY pick is spent collapses to a single sold-out tile for the crop.
    // That tile is the template card, but its verdict is carried in `soldOut`
    // rather than read off the listing — orders decrement the harvest row, never
    // the template's stock_qty, so the template's own number is stale here.
    const cards: DisplayCard[] = []
    for (const item of items) {
      const hs = harvestsByListing[item.id] ?? []
      // A harvest is sold out on its own stock — the template's status says
      // nothing about a pick that still has kilos left, nor the reverse. null
      // stock means quantity not tracked, which is not zero.
      const live = hs.filter((h) => h.stock_qty == null || h.stock_qty > 0)
      if (live.length) {
        for (const h of live) {
          cards.push({ item, harvest: h, key: h.id, sortAt: ts(h.harvested_at), soldOut: false })
        }
      } else if (hs.length) {
        cards.push({ item, key: item.id, sortAt: ts(item.latest_harvested_at), soldOut: true })
      } else {
        cards.push({ item, key: item.id, sortAt: ts(item.latest_harvested_at), soldOut: isSoldOutListing(item) })
      }
    }

    cards.sort((a, b) => {
      // Sold-out tiles stay in the feed but sink below everything buyable,
      // whichever sort the buyer picked — they are context, not the offer.
      if (a.soldOut !== b.soldOut) return a.soldOut ? 1 : -1
      if (sortBy === 'rating') {
        return (b.item.rating_avg ?? 0) - (a.item.rating_avg ?? 0) || (b.item.review_count ?? 0) - (a.item.review_count ?? 0)
      }
      if (sortBy === 'purchases') {
        return (b.item.purchase_count ?? 0) - (a.item.purchase_count ?? 0)
      }
      // 'fresh' — most recent harvest date/time first.
      return b.sortAt - a.sortAt
    })
    return cards
  }, [filtered, consumerLat, consumerLng, buyer, distanceFilter, harvestsByListing, farmerFilter, sortBy])

  // Draw the grid FEED_PAGE_SIZE cards at a time (see src/lib/feedPaging.ts).
  // Back to the first page only when the buyer changes what they're looking
  // at — NOT on the silent background refetches, which would collapse the
  // list under someone who has scrolled down.
  // Compared by value, so a remount that restores the same view (or the
  // location arriving from storage unchanged) keeps the restored count.
  const [visibleCount, setVisibleCount] = useState(() => restored?.visibleCount ?? FEED_PAGE_SIZE)
  const viewKey = feedViewKey({ search, method, category, farmerFilter, distanceFilter, sortBy, consumerLat, consumerLng })
  const lastViewKey = useRef(viewKey)
  useEffect(() => {
    if (lastViewKey.current === viewKey) return
    lastViewKey.current = viewKey
    setVisibleCount(FEED_PAGE_SIZE)
  }, [viewKey])

  // Sentinel sits under the drawn cards; FEED_PREFETCH_MARGIN makes it fire
  // ~2 screens early so the next batch is ready before the buyer gets there.
  // Re-created per batch: if the sentinel is still inside the margin after a
  // batch (tall screen), the fresh observer fires again straight away.
  // `loading` is a dependency because the sentinel only mounts once loading
  // ends — without it the observer was never attached on first load.
  const sentinelRef = useRef<HTMLDivElement>(null)
  const totalCards = displayItems.length
  const hasMore = visibleCount < totalCards
  useEffect(() => {
    if (loading || !hasMore) return
    // Very old browsers: no observer, so just draw everything.
    if (typeof IntersectionObserver === 'undefined') { setVisibleCount(totalCards); return }
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        // Transition: adding cards never blocks a scroll or a tap.
        startTransition(() => setVisibleCount((c) => nextVisibleCount(c, totalCards)))
      }
    }, { rootMargin: FEED_PREFETCH_MARGIN })
    io.observe(el)
    return () => io.disconnect()
  }, [visibleCount, totalCards, hasMore, loading])

  // Warm the next batch's cover photos while the phone is idle, so when those
  // cards are drawn their image is already in the cache instead of popping in.
  useEffect(() => {
    if (!hasMore) return
    const urls = nextBatchCoverUrls(displayItems.map((c) => c.item), visibleCount)
    const warm = () => urls.forEach((u) => { const img = new window.Image(); img.src = u })
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(warm)
      return () => w.cancelIdleCallback?.(id)
    }
    const t = setTimeout(warm, 500)
    return () => clearTimeout(t)
  }, [displayItems, visibleCount, hasMore])

  // ── Keep the place for when the buyer comes back (src/lib/feedRestore.ts) ──
  const gridRef = useRef<HTMLDivElement>(null)
  // While the restore is lining the feed up, the scroll it causes must not be
  // saved as the buyer's own position.
  const restoringRef = useRef(false)
  const posRef = useRef<{ anchor: FeedAnchor | null; scrollY: number }>({ anchor: restored?.anchor ?? null, scrollY: restored?.scrollY ?? 0 })

  // The card at the top of the screen. Stops at the first one still on screen.
  const measureAnchor = useCallback((): FeedAnchor | null => {
    const grid = gridRef.current
    if (!grid) return null
    const cards: { key: string; top: number; bottom: number }[] = []
    for (const el of grid.querySelectorAll<HTMLElement>('[data-feed-key]')) {
      const r = el.getBoundingClientRect()
      cards.push({ key: el.dataset.feedKey ?? '', top: r.top, bottom: r.bottom })
      if (r.bottom > 0) break
    }
    return pickAnchor(cards)
  }, [])

  const recordPosition = useCallback(() => {
    if (restoringRef.current) return
    const anchor = measureAnchor()
    // No grid (unmounting, skeleton, empty) — keep the last good position.
    if (!anchor) return
    posRef.current = { anchor, scrollY: window.scrollY }
    updateFeedSnapshot(posRef.current)
  }, [measureAnchor])

  // Saved as the feed changes…
  useEffect(() => {
    if (loading) return
    saveFeedSnapshot<FeedData>({
      data: { available, comingSoon, harvestsByListing, farmerCount },
      fetchedAt: lastFetchAt.current,
      filters: { search, method, category, sortBy, farmerFilter },
      consumerLat, consumerLng, consumerLocationName,
      visibleCount,
      anchor: posRef.current.anchor,
      scrollY: posRef.current.scrollY,
    })
  }, [loading, available, comingSoon, harvestsByListing, farmerCount, search, method, category, sortBy, farmerFilter, consumerLat, consumerLng, consumerLocationName, visibleCount])

  // …and the position as the buyer scrolls (settled, not every frame).
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null
    const onScroll = () => {
      if (t) clearTimeout(t)
      t = setTimeout(recordPosition, 120)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (t) clearTimeout(t)
    }
  }, [recordPosition])

  // Back to the same card at the same height. Kept lined up while the boxes
  // above the grid (fresh / upcoming harvests) load and push it down, until
  // the buyer touches the screen or 2.5 s pass.
  useLayoutEffect(() => {
    if (!restored) return
    restoringRef.current = true
    const align = () => {
      const a = restored.anchor
      const el = a ? gridRef.current?.querySelector<HTMLElement>(`[data-feed-key="${CSS.escape(a.key)}"]`) : null
      if (a && el) {
        const d = scrollDeltaFor(a, el.getBoundingClientRect().top)
        if (Math.abs(d) >= 1) window.scrollBy(0, d)
      } else if (Math.abs(window.scrollY - restored.scrollY) >= 1) {
        // That card is gone (sold out, filtered): the same height instead.
        window.scrollTo(0, restored.scrollY)
      }
    }
    align()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align)
    ro?.observe(document.body)
    const userEvents = ['touchstart', 'wheel', 'keydown', 'mousedown'] as const
    let stopped = false
    const stop = () => {
      if (stopped) return
      stopped = true
      ro?.disconnect()
      clearTimeout(timer)
      window.removeEventListener('scroll', align)
      userEvents.forEach((ev) => window.removeEventListener(ev, stop, true))
      restoringRef.current = false
    }
    const timer = setTimeout(stop, 2500)
    // The browser's own scroll restore can land after this; put it back.
    window.addEventListener('scroll', align, { passive: true })
    userEvents.forEach((ev) => window.addEventListener(ev, stop, { capture: true, passive: true }))
    return stop
  }, [restored])

  return (
    <main className="min-h-screen bg-[#faf8f3] pb-12">
      <RoleGateModal />
      <GlobalNav activeTab="consumer" />

      {/* ── Top: title, search, location, Local/Far/All ──
          Minimal redesign (2026-12-21): one calm green band with the search
          right under the title, then the buyer's location and the three
          location chips. Everything below sits on a soft cream page. */}
      <div className="bg-green-900 rounded-b-[28px]">
        <div className="max-w-3xl mx-auto px-4 pt-4 pb-5 space-y-3">
          <div>
            <h1 className="text-xl sm:text-3xl font-extrabold text-white leading-snug">
              {L('Fresh from your local farmers', 'మీ స్థానిక రైతుల నుండి తాజా ఆహారం')}
            </h1>
            <p className="text-green-300 text-xs mt-0.5">
              {L('Straight from the farm. No Middlemen', 'నేరుగా పొలం నుండి. మధ్యవర్తులు లేరు')}
            </p>
          </div>

          <ProduceSearchBox value={search} onChange={setSearch} placeholder={L('Search fresh, natural produce…', 'తాజా, సహజ ఉత్పత్తులు వెతకండి…')} />

          {/* Location on its own full-width line, so on a narrow phone it
              never squeezes into the chips. My orders lives on the bottom
              bar's Orders tab. Local / Far need a location, so without one a
              tap opens the location sheet. */}
          <button
            onClick={() => setShowLocationSheet(true)}
            aria-label={L('Set location', 'లొకేషన్ పెట్టండి')}
            className="flex w-full min-w-0 items-center gap-2 rounded-full bg-green-800/70 active:bg-green-800 px-4 py-2.5 text-left"
          >
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 text-green-300">
              <path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" />
            </svg>
            <span className="truncate flex-1 text-sm font-semibold text-white">
              {consumerLocationName || L('Set your location', 'మీ లొకేషన్ పెట్టండి')}
            </span>
            <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 text-green-300">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          <div className="flex flex-wrap gap-2" role="group" aria-label={L('Show harvests from', 'ఎక్కడి కోతలు చూపించాలి')}>
            {FEED_LOCATION_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={distanceFilter === f}
                onClick={() => {
                  setDistanceFilter(f)
                  if (f !== 'all' && !(consumerLat && consumerLng)) setShowLocationSheet(true)
                }}
                className={`flex-shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold leading-tight border transition-colors ${
                  distanceFilter === f
                    ? 'bg-white text-green-900 border-white'
                    : 'bg-transparent text-green-100 border-green-600 active:bg-green-800'
                }`}
              >
                {L(FEED_LOCATION_LABELS[f].en, FEED_LOCATION_LABELS[f].te)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 mt-4 space-y-5">
        {/* The photo slider and upcoming harvests, as before (side by side on
            larger screens, stacked on mobile). Each renders nothing when it
            has nothing to show. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <HarvestSlider {...harvestSlides} />
          <UpcomingHarvestsTable />
        </div>

        {/* ── Categories ── round icon tiles, one tap filters the grid. */}
        <section aria-label={L('Categories', 'వర్గాలు')}>
          <h2 className="text-base font-extrabold text-gray-900 mb-2">{L('Categories', 'వర్గాలు')}</h2>
          <div className="flex gap-3 overflow-x-auto scrollbar-hide -mx-4 px-4 pb-1">
            {CATEGORIES.map((chip) => {
              const on = category === chip.key
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCategory(chip.key)}
                  className="flex-shrink-0 w-[68px] flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
                >
                  <span
                    aria-hidden
                    className={`w-16 h-16 rounded-2xl flex items-center justify-center text-3xl border transition-colors ${
                      on ? 'bg-green-50 border-green-700 ring-1 ring-green-700' : 'bg-white border-gray-200'
                    }`}
                  >
                    {CATEGORY_ICON[chip.key] ?? '🌿'}
                  </span>
                  <span className={`text-[11px] leading-tight text-center line-clamp-2 ${on ? 'font-extrabold text-green-900' : 'font-semibold text-gray-600'}`}>
                    {L(chip.en, chip.te)}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        {/* ── Method · sort · farmer ── three quiet dropdowns in one row
            instead of three full-width boxes. */}
        <div className="grid grid-cols-3 gap-2">
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            aria-label={L('Farming method', 'సాగు పద్ధతి')}
            className={FILTER_SELECT}
          >
            <option value="all">{L('All methods', 'అన్ని పద్ధతులు')}</option>
            <option value="natural">{L('Natural', 'సహజం')}</option>
            <option value="organic">{L('Organic', 'సేంద్రీయ')}</option>
            <option value="low_chemical">{L('Semi Organic', 'సెమీ ఆర్గానిక్')}</option>
            <option value="chemical">{L('Chemical', 'రసాయన')}</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'fresh' | 'rating' | 'purchases')}
            aria-label={L('Sort', 'క్రమం')}
            className={FILTER_SELECT}
          >
            <option value="fresh">{L('Freshest', 'తాజావి ముందు')}</option>
            <option value="rating">{L('Top rated', 'టాప్ రేటెడ్')}</option>
            <option value="purchases">{L('Most bought', 'ఎక్కువ కొన్నవి')}</option>
          </select>
          <select
            value={farmerFilter}
            onChange={(e) => setFarmerFilter(e.target.value)}
            aria-label={L('Farmer', 'రైతు')}
            className={FILTER_SELECT}
          >
            <option value="all">{L('All farmers', 'రైతులందరూ')}</option>
            {farmerOptions.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Available now ────────────────────── */}
      <div className="max-w-3xl mx-auto px-3 mt-6">
        <div className="flex items-end justify-between mb-3 px-1">
          <div>
            <h2 className="text-lg font-extrabold text-gray-900">{L('Fresh Harvests', 'తాజా కోతలు')}</h2>
            <p className="text-gray-500 font-medium text-xs leading-tight">
              {L('Fresh from farms nearby', 'దగ్గర్లోని ఫామ్‌ల నుండి తాజాగా')}
            </p>
          </div>
          {!loading && (
            <span className="text-xs font-semibold text-gray-400">
              {displayItems.length} {L('items', 'వస్తువులు')}
            </span>
          )}
        </div>

        {loading ? (
          <LoadingSkeleton />
        ) : displayItems.length === 0 ? (
          // Blame the location filter only when it actually ran. With no
          // location set nothing was filtered out, so an empty grid there
          // means "no produce", not "none nearby".
          distanceFilter !== 'all' && consumerLat && consumerLng ? (
            <DistanceEmptyState filter={distanceFilter} area={buyer ? nearestPlace(buyer.lat, buyer.lng).name : null} onClear={() => setDistanceFilter('all')} />
          ) : (
            <EmptyState />
          )
        ) : (
          // Tapping a card saves exactly where the buyer was, before leaving.
          <div ref={gridRef} onClickCapture={recordPosition} className={PRODUCE_GRID_CLASS}>
            {displayItems.slice(0, visibleCount).map((card, i) => (
              <ProduceCard
                key={card.key}
                anchorKey={card.key}
                item={card.item}
                harvest={card.harvest}
                soldOut={card.soldOut}
                distanceKm={card.item.distKm}
                distanceApprox={card.item.distApprox}
                transport={card.item.reach.kind === 'transport' && buyer?.state ? { charge: card.item.reach.charge, state: buyer.state } : null}
                priority={i < 4}
              />
            ))}
          </div>
        )}
        {!loading && hasMore && (
          // Load-more sentinel: scrolling near it draws the next batch.
          <div ref={sentinelRef} className="flex justify-center py-4" aria-hidden="true">
            <span className="h-5 w-5 rounded-full border-2 border-green-700 border-t-transparent animate-spin" />
          </div>
        )}
      </div>

      {/* ── Coming soon ──────────────────────── */}
      {!loading && comingSoon.length > 0 && (
        <div className="max-w-3xl mx-auto px-3 mt-10">
          <div className="mb-4">
            <h2 className="text-xl font-extrabold text-gray-900">{L('Coming soon', 'త్వరలో వస్తుంది')}</h2>
            <p className="text-amber-600 font-semibold text-sm">
              {L('Reserve early', 'ముందుగానే రిజర్వ్')}
            </p>
          </div>
          <div className={PRODUCE_GRID_CLASS}>
            {comingSoon.map((item) => (
              <ComingSoonCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      )}

      {/* ── Demand intent banner ─────────────── */}
      <DemandIntentBanner />

      {/* ── Floating cart button ─────────────── */}
      <CartFab />

      {/* ── Location bottom sheet ─────────────── */}
      {showLocationSheet && (
        <LocationBottomSheet
          onSet={saveConsumerLocation}
          onClose={() => {
            localStorage.setItem('yff_location_prompted', '1')
            setShowLocationSheet(false)
          }}
        />
      )}
    </main>
  )
}

/* ─── Produce card ──────────────────────────────────────── */
// `harvest` present → this tile is one specific harvest of the produce (its own
// pick date, shelf life and stock; tapping opens the harvest page and Add puts
// that harvest in the cart). Absent → the produce template, either for produce
// with no logged harvest or as the single sold-out tile standing for a produce
// whose every pick is spent. Everything else (photos, price, farmer, quality,
// reviews) is inherited from the produce_listing either way.
//
// `soldOut` is the grid's verdict (see the expansion in displayItems). It has to
// come from there for the collapsed tile: nothing decrements the template's
// stock_qty when a harvest sells out, so the listing's own number would still
// claim kilos that are gone.
function ProduceCard({ item, harvest, soldOut, distanceKm, distanceApprox, transport, priority, anchorKey }: { item: ProduceListing; harvest?: GridHarvest; soldOut?: boolean; distanceKm?: number | null; distanceApprox?: boolean; transport?: { charge: number; state: 'AP' | 'TG' } | null; priority?: boolean; anchorKey?: string }) {
  const emoji       = item.emoji ?? '🌿'
  const method      = item.method?.toLowerCase() ?? 'natural'
  const methodPill  = METHOD_PILL[method]  ?? 'bg-green-600 text-white'
  const methodShort = METHOD_SHORT[method] ?? METHOD_SHORT.natural
  const farmer      = item.farmer
  const farmerHref  = farmer ? `/farmer/${farmer.slug}` : '#'
  // A seller who resells other farmers' produce must be legible as such before
  // the buyer taps anything — the whole point of the feature is that the grower
  // is never hidden behind the middleman.
  const isAggregator  = farmer?.account_type === 'aggregator'
  const pickupOnly    = !canDeliver(normalizeDeliveryMode(item.delivery_mode))
  const sourceName    = harvest?.source_farmer_name ?? null
  const sourceVillage = harvest?.source_farmer_village ?? null
  // Harvest card links to the harvest page and is keyed on the harvest; template
  // card links to the produce page and is keyed on the listing.
  const produceHref = harvest ? `/consumer/harvest/${harvest.id}` : `/consumer/produce/${item.id}`
  const cartKey     = harvest ? harvest.id : item.id
  const unit        = harvest?.unit || item.unit || 'kg'
  // Smallest quantity this produce sells in — 250 g mirchi, 1 kg rice. Set on
  // the listing, so every harvest under it inherits the same step.
  const saleStep    = normalizeStep(item.sale_step, unit)

  // Clock + freshness: from THIS harvest when it's a harvest card, else the
  // produce's fallback (latest logged / Edit-form harvest date).
  const clockAt    = harvest ? harvest.harvested_at : (item.latest_harvested_at ?? null)
  // (Shelf life is no longer read here — the card shows the harvest clock only,
  // not the freshness countdown. It still drives the Fresh Harvests shelf.)
  // Stock: the harvest carries its own; the template uses the listing's.
  const baseStock  = harvest ? (harvest.stock_qty ?? null) : (item.stock_qty ?? null)

  const { tx, lang, L } = useLang()
  const { cart, addItem, setQty } = useCart()
  const inCart = cart[cartKey]

  // A real seller is enough to buy from. The farmer's phone is not public
  // since the security fix (2026-11-04), so it can't be the test — it was, and
  // every card fell back to "View" (fixed 2026-11-05).
  const canAdd = !!farmer

  const [liveStock, setLiveStock] = useState<number | null>(baseStock)
  const [stockMsg, setStockMsg]   = useState('')
  const [adding, setAdding]       = useState(false)
  // Open while the buyer decides whether to wait for the next harvest.
  const [askPreorder, setAskPreorder] = useState(false)

  // All photos for this produce (cover first) — an Amazon/Flipkart-style swipe
  // gallery on the card. activeImg tracks which slide is centred, for the dots.
  const gallery = (item.image_urls && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []))
    .filter(Boolean) as string[]
  const [showReviews, setShowReviews] = useState(false)

  useEffect(() => { setLiveStock(baseStock) }, [baseStock])

  // A harvest tile judges itself by the harvest's own stock — the template
  // being 'sold_out' says nothing about a pick that still has kilos left. A
  // template tile has no second source, so its status counts too.
  const isOutOfStock = soldOut
    || (harvest
      ? liveStock !== null && liveStock <= 0
      : (liveStock !== null && liveStock <= 0) || isSoldOutListing(item))
  // A pre-order line is not drawn from stock, so nothing caps it — with
  // liveStock at 0 the +/- controls would otherwise sit at "maximum reached".
  const stockCap     = inCart?.preorder === true ? null : liveStock
  const atMax        = stockCap !== null && inCart != null && inCart.qty >= stockCap
  // When the farmer set a cadence, the date the next pick is due.
  const nextHarvestAt = nextHarvestDate({
    lastHarvestedAt: harvest?.harvested_at ?? item.latest_harvested_at ?? item.harvest_date ?? null,
    frequency: item.harvest_frequency,
    frequencyCount: item.harvest_frequency_count,
    availabilityTo: item.availability_to,
  })
  const nextHarvestLabel = formatHarvestDate(nextHarvestAt)

  const handleAdd = async () => {
    if (!farmer) return
    // No login to add (2026-12-18 UX review): the cart lives on the phone, and
    // login is asked once, at "Place order".
    // Out of stock is a question now, not a wall — see PreorderConfirm.
    if (isOutOfStock) { setAskPreorder(true); return }
    void doAdd()
  }

  const doAdd = async (preorder = false) => {
    if (!farmer) return
    setAdding(true)
    setStockMsg('')

    // Re-read the live stock from the right source: the harvest's own row for a
    // harvest card, else the produce listing.
    const { data } = harvest
      ? await supabase.from('harvests').select('stock_qty').eq('id', harvest.id).single()
      : await supabase.from('produce_listings').select('stock_qty').eq('id', item.id).single()

    const fresh = data?.stock_qty ?? null
    if (fresh !== null) setLiveStock(fresh)
    setAdding(false)

    // A pre-order deliberately skips every stock guard below: there is nothing
    // to check it against, which is exactly what the buyer just agreed to.
    if (fresh !== null && !preorder) {
      if (fresh <= 0) {
        setStockMsg(L('Out of stock', 'అయిపోయింది'))
        return
      }
      const curQty = inCart?.qty ?? 0
      if (curQty >= fresh) {
        setStockMsg(`${L('Maximum available', 'గరిష్ట పరిమాణం')}: ${formatQty(fresh)} ${localizeUnit(unit, lang)}`)
        return
      }
      if (curQty + 1 > fresh) {
        setStockMsg(L(`Stock updated, only ${fresh} ${unit} available`, `స్టాక్ మారింది, కేవలం ${fresh} ${unit} అందుబాటులో`))
        return
      }
    }

    addItem({
      listingId: item.id,
      // Harvest card → tie the cart line to this harvest (own date/shelf/stock),
      // so two harvests of the same produce are separate lines.
      // The cart keeps keying the line by this harvest, so one pick stays one
      // line. A pre-order just does not inherit its freshness — it will be
      // filled from the NEXT pick, so this one's harvest time and shelf life
      // would be a lie. The order's harvest link is dropped server-side.
      ...(harvest
        ? {
            harvestId: harvest.id,
            ...(preorder ? {} : {
              harvestedAt: harvest.harvested_at,
              shelfLifeDays: harvest.shelf_life_days ?? item.shelf_life_days ?? undefined,
            }),
          }
        : {}),
      name: item.name,
      variety: item.variety,
      emoji: item.emoji,
      unit,
      // undefined, not 0, on a pre-order: snapToStep caps a line at stockQty,
      // so a zero would clamp it to nothing the moment it was added.
      stockQty: preorder ? undefined : (fresh != null ? fresh : (baseStock ?? undefined)),
      preorder: preorder || undefined,
      preorderExpectedDate: preorder ? (nextHarvestAt ?? undefined) : undefined,
      saleStep: item.sale_step ?? undefined,
      pricePerKg: item.price_tier_1_price,
      // Sold in packs (2026-11-10): pack size/price/tiers, and the step = one pack.
      ...cartPackFields(item),
      // Cargo produce: its ToPay services, for the checkout's pick (2026-11-10).
      ...cartCargoFields(item as Parameters<typeof cartCargoFields>[0]),
      priceTier1Qty: item.price_tier_1_qty,
      priceTier1Price: item.price_tier_1_price,
      priceTier2Qty: item.price_tier_2_qty,
      priceTier2Price: item.price_tier_2_price,
      priceTier3Price: item.price_tier_3_price,
      farmerId: farmer.id,
      farmerName: farmer.name,
      farmerPhone: '',
      farmerVillage: farmer.village,
      farmerSlug: farmer.slug,
      farmerPickupLocations: farmer.pickup_locations ?? [],
      farmerPickupSlots: normalizePickupSchedule(farmer.pickup_slots, farmer.pickup_locations ?? []),
      // Transportable from further away: the cart sends it by courier with this charge.
      ...(transport ? { transportCharge: transport.charge, transportState: transport.state } : {}),
    })
  }

  const handleInc = () => {
    if (stockCap !== null && inCart.qty >= stockCap) {
      setStockMsg(`${L('Maximum available', 'గరిష్ట పరిమాణం')}: ${formatQty(stockCap)} ${localizeUnit(unit, lang)}`)
      return
    }
    setStockMsg('')
    setQty(cartKey, stepUp(inCart.qty, saleStep, stockCap))
  }

  const chips: TileChip[] = []
  if (clockAt) chips.push({ key: 'clock', icon: '⏱', text: harvestClock(clockAt, L), tone: 'green' })
  if (isAggregator) chips.push({ key: 'agg', icon: '🤝', text: L('Aggregator', 'సమీకరణదారు'), tone: 'amber' })
  // Told up front, so it isn't a surprise in the cart.
  if (pickupOnly) chips.push({ key: 'pickup', icon: '🚶', text: L('Pickup only', 'పికప్ మాత్రమే'), tone: 'gray' })
  // From further away, sent by the farmer's courier (2026-11-05).
  if (transport) chips.push({ key: 'transport', icon: '🚚', text: transport.charge > 0 ? L(`Delivers to you · ₹${transport.charge} transport`, `మీకు డెలివరీ · రవాణా ₹${transport.charge}`) : L('Delivers to you · free transport', 'మీకు డెలివరీ · రవాణా ఉచితం'), tone: 'blue' })

  return (
    <ProduceTile
      anchorKey={anchorKey}
      href={produceHref}
      name={localizeName(item.name, lang, item.translations)}
      variety={item.variety ? localizeName(item.variety, lang, item.translations, 'variety') : null}
      // The grower, on its own line directly under the crop name: three
      // aggregator tiles of the same crop are three different farmers' produce.
      growerLine={isAggregator && sourceName ? `${L('from', 'నుండి')} ${sourceName}${sourceVillage ? `, ${sourceVillage}` : ''}` : null}
      images={gallery}
      emoji={emoji}
      method={{ className: methodPill, label: L(methodShort.en, methodShort.te) }}
      priority={priority}
      topLeft={
        <ShareButton
          info={{
            id: item.id,
            name: item.name,
            variety: item.variety,
            emoji: item.emoji,
            method: item.method,
            // A pack produce shares "₹25/250 g pack" (2026-11-10).
            pricePerUnit: packPriceTag(item)?.price ?? item.price_tier_1_price,
            unit: packPriceTag(item) ? `${packPriceTag(item)!.pack} pack` : unit,
            farmerName: farmer?.name,
            farmerVillage: farmer?.village,
            imageUrl: coverImageUrl(item),
          }}
        />
      }
      // Harvest clock only — the freshness countdown is gone from every
      // consumer surface (it read as an expiry warning on good produce).
      chips={chips}
      seller={farmer ? { icon: isAggregator ? '🤝' : '👨‍🌾', text: `${farmer.name} · ${farmer.village}`, href: farmerHref, linkText: tx.viewProfile } : null}
      meta={
        <>
          {/* Distance (only when location set) */}
          {distanceKm != null && (
            <p className="text-[11px] font-semibold text-blue-700 truncate mt-0.5">
              📍 {distanceApprox ? '~' : ''}{formatDistance(distanceKm, L)} {L('away', 'దూరంలో')}
            </p>
          )}
          {/* Buyer rating — tap to read reviews. Only when at least one exists. */}
          {(item.review_count ?? 0) > 0 && item.rating_avg != null && (
            <button
              type="button"
              onClick={() => setShowReviews(true)}
              className="flex items-center gap-1 mt-1 active:opacity-70"
            >
              <span className="inline-flex items-center gap-0.5 bg-green-700 text-white text-[11px] font-bold rounded px-1.5 py-0.5">
                {item.rating_avg.toFixed(1)} ★
              </span>
              <span className="text-[11px] text-[#666] underline">
                {item.review_count} {item.review_count === 1 ? L('review', 'సమీక్ష') : L('reviews', 'సమీక్షలు')}
              </span>
            </button>
          )}
        </>
      }
      // Sold in packs: "₹25/250 g" — the price of one pack (2026-11-10).
      price={packPriceTag(item)
        ? { main: `₹${packPriceTag(item)!.price}`, unit: packPriceTag(item)!.pack }
        : { main: item.price_tier_1_price ? `₹${item.price_tier_1_price}` : '—', unit: localizeUnit(unit, lang) }}
      // With nothing left it names the next harvest instead of declaring the
      // produce dead — amber (waiting), never red (gone).
      badge={(liveStock != null || isOutOfStock) ? {
        tone: isOutOfStock ? 'amber' : 'gray',
        text: isOutOfStock
          ? (nextHarvestLabel
              ? L(`Next harvest ~${nextHarvestLabel}`, `తదుపరి కోత ~${nextHarvestLabel}`)
              : L('Next harvest soon', 'తదుపరి కోత త్వరలో'))
          : `${formatQty(liveStock)} ${localizeUnit(unit, lang)} ${L('left', 'మిగిలింది')}`,
      } : null}
      message={stockMsg || null}
      cta={!canAdd ? (
        <Link
          href={farmerHref}
          className="flex items-center justify-center w-full h-10 bg-[#1a5c2a] text-white font-bold rounded-full text-sm"
        >
          {L('View', 'చూడండి')}
        </Link>
      ) : !inCart ? (
        <button
          onClick={handleAdd}
          disabled={adding}
          className={`w-full h-10 active:scale-[0.97] transition-transform text-white font-bold rounded-full text-sm disabled:opacity-60 whitespace-nowrap ${
            isOutOfStock ? 'bg-amber-700' : 'bg-[#1a5c2a]'
          }`}
        >
          {adding
            ? L('Checking...', 'తనిఖీ')
            : isOutOfStock
              ? L('Pre-order', 'ముందస్తు ఆర్డర్')
              : L('+ Add', 'చేర్చు')}
        </button>
      ) : (
        <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-full h-10 px-1.5">
          <button
            onClick={() => { setQty(cartKey, stepDown(inCart.qty, saleStep)); setStockMsg('') }}
            className="w-7 h-7 rounded-full bg-white border border-green-300 text-green-800 text-lg font-bold leading-none"
            aria-label={L('Decrease', 'తగ్గించు')}
          >
            −
          </button>
          <EditableQty
            qty={inCart.qty}
            unit={localizeUnit(unit, lang)}
            max={stockCap}
            step={saleStep}
            onChange={(n) => { setQty(cartKey, n); setStockMsg('') }}
            inputClassName="font-extrabold text-green-900 text-sm"
            unitClassName="font-extrabold text-green-900 text-sm"
          />
          <button
            onClick={handleInc}
            disabled={atMax}
            className={`w-7 h-7 rounded-full text-lg font-bold leading-none transition-colors ${
              atMax
                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                : 'bg-green-700 text-white'
            }`}
            aria-label={L('Increase', 'పెంచు')}
          >
            +
          </button>
        </div>
      )}
    >
      {showReviews && (
        <ProduceReviewsModal
          listingId={item.id}
          produceName={localizeName(item.name, lang, item.translations)}
          onClose={() => setShowReviews(false)}
        />
      )}

      {askPreorder && (
        <PreorderConfirm
          produceName={localizeName(item.name, lang, item.translations)}
          expectedDate={nextHarvestAt}
          onConfirm={() => { setAskPreorder(false); void doAdd(true) }}
          onCancel={() => setAskPreorder(false)}
        />
      )}
    </ProduceTile>
  )
}

/* ─── Coming soon card ──────────────────────────────────── */
function ComingSoonCard({ item }: { item: ProduceListing }) {
  const { lang, L }  = useLang()
  const emoji     = item.emoji ?? '🌱'
  const produceBg = PRODUCE_BG[emoji] ?? DEFAULT_PRODUCE_BG
  const farmer    = item.farmer
  const farmerHref = farmer ? `/farmer/${farmer.slug}` : '#'

  return (
    <div className="bg-white rounded-2xl overflow-hidden border border-dashed border-amber-300 flex flex-col h-full">
      <Link href={farmerHref} className="relative block h-40 w-full flex-shrink-0">
        <div
          className="w-full h-full flex items-center justify-center"
          style={{ backgroundColor: produceBg }}
        >
          <span className="text-5xl">{emoji}</span>
        </div>
        <span className="absolute top-2 right-2 bg-amber-500 text-white text-[10px] font-bold rounded-full px-1.5 py-0.5 shadow-sm">
          {L('Soon', 'త్వరలో')}
        </span>
      </Link>

      <div className="p-3 flex flex-col flex-1 min-w-0">
        <h3 className="font-bold text-[15px] leading-[1.2] text-gray-700 truncate">{localizeName(item.name, lang, item.translations)}</h3>
        {item.variety && (
          <p className="text-[12px] text-[#666] truncate mt-0.5">{localizeName(item.variety, lang, item.translations, 'variety')}</p>
        )}
        {farmer && (
          <p className="text-[11px] text-[#666] truncate mt-1">👨‍🌾 {farmer.name} · {farmer.village}</p>
        )}
        {item.available_to && (
          <p className="text-[11px] text-amber-600 font-semibold truncate mt-1">
            {L('Ready', 'సిద్ధం')}: {new Date(item.available_to).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
          </p>
        )}
        {farmer && (
          <div className="mt-auto pt-2.5">
            <Link
              href={farmerHref}
              className="flex items-center justify-center w-full h-10 border-2 border-[#1a5c2a] text-[#1a5c2a] font-bold rounded-full text-sm"
            >
              {L('View', 'చూడండి')}
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}

/* ─── Loading skeleton ──────────────────────────────────── */
function LoadingSkeleton() {
  return (
    <div className={PRODUCE_GRID_CLASS}>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="bg-white rounded-2xl overflow-hidden border border-gray-100 animate-pulse">
          <div className="h-40 bg-gray-100" />
          <div className="p-3 space-y-2">
            <div className="h-4 bg-gray-100 rounded w-3/4" />
            <div className="h-3 bg-gray-100 rounded w-1/2" />
            <div className="h-3 bg-gray-100 rounded w-2/3" />
            <div className="h-10 bg-gray-100 rounded-full mt-3" />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ─── Distance empty state ──────────────────────────────── */
function DistanceEmptyState({ filter, area, onClear }: { filter: 'local' | 'far'; area?: string | null; onClear: () => void }) {
  const { L } = useLang()
  return (
    <div className="text-center py-14">
      <div className="text-6xl mb-4">📍</div>
      <p className="text-gray-800 font-bold text-lg">
        {filter === 'local'
          ? L(`No local farmers near ${area ?? 'you'} yet`, `${area ?? 'మీ'} దగ్గర ఇంకా స్థానిక రైతులు లేరు`)
          : L(`No far-away farmer sends to ${area ?? 'your area'} yet`, `దూరంలోని ఏ రైతూ ఇంకా ${area ?? 'మీ ప్రాంతానికి'} పంపడం లేదు`)}
      </p>
      <p className="text-gray-400 text-xs mt-2 leading-snug px-8">
        {L('Farmers nearby may not have set their location yet.', 'దగ్గరలోని రైతులు ఇంకా లొకేషన్ పెట్టలేదు.')}
      </p>
      <button
        onClick={onClear}
        className="mt-5 bg-green-700 text-white font-bold px-6 py-3 rounded-full text-sm"
      >
        {L('Show all harvests', 'అన్ని కోతలు చూపించు')}
      </button>
    </div>
  )
}

/* ─── Empty state ───────────────────────────────────────── */
function EmptyState() {
  const { L } = useLang()
  return (
    <div className="text-center py-14">
      <div className="text-6xl mb-4">🔍</div>
      <p className="text-gray-800 font-bold text-lg">{L('No harvests found', 'కోతలు కనుగొనబడలేదు')}</p>
      <p className="text-gray-400 text-sm mt-2">
        {L('Try a different search or category', 'వేరే వెతకండి లేదా వేరే వర్గాన్ని ఎంచుకోండి')}
      </p>
    </div>
  )
}

/* ─── Location bottom sheet ─────────────────────────────────── */
function LocationBottomSheet({
  onSet,
  onClose,
}: {
  onSet: (lat: number, lng: number, name: string) => void
  onClose: () => void
}) {
  const { L } = useLang()
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [gpsError, setGpsError]   = useState('')

  const handleGPS = () => {
    if (!navigator.geolocation) {
      setGpsError(L('GPS not supported on this device', 'GPS అందుబాటులో లేదు'))
      return
    }
    setGpsStatus('loading')
    setGpsError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        const name = nearestTown(latitude, longitude)
        onSet(latitude, longitude, name)
      },
      (err) => {
        setGpsStatus('error')
        setGpsError(
          err.code === 1
            ? L('Location access denied. Search your town below.', 'లొకేషన్ అనుమతి లేదు. పట్టణం వెతకండి.')
            : L('Could not get GPS. Search your town below.', 'GPS రాలేదు. పట్టణం వెతకండి.')
        )
      },
      { timeout: 12000, enableHighAccuracy: true },
    )
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-end justify-center">
      <div className="bg-white w-full max-w-md rounded-t-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-extrabold text-gray-900 text-lg leading-tight">
              {L('Where are you?', 'మీరు ఎక్కడ ఉన్నారు?')}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {L('See harvests from farmers near you', 'దగ్గరలోని రైతుల కోతలు చూడండి')}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 text-3xl leading-none p-1">×</button>
        </div>

        {/* GPS button */}
        <button
          onClick={handleGPS}
          disabled={gpsStatus === 'loading'}
          className="w-full flex items-center justify-center gap-2 bg-green-700 text-white font-bold py-4 rounded-xl text-base active:bg-green-800 disabled:opacity-60"
        >
          {gpsStatus === 'loading' ? (
            <>
              <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              {L('Detecting...', 'వెతుకుతోంది')}
            </>
          ) : (
            <>{L('📍 Use my current location', 'నా లొకేషన్ వాడండి')}</>
          )}
        </button>

        {gpsError && (
          <p className="text-xs text-red-600 bg-red-50 rounded-xl px-3 py-2 leading-snug">{gpsError}</p>
        )}

        {/* Divider */}
        <div className="flex items-center gap-3">
          <div className="flex-1 border-t border-gray-200" />
          <span className="text-xs text-gray-400 font-semibold">{L('OR', 'లేదా')}</span>
          <div className="flex-1 border-t border-gray-200" />
        </div>

        {/* Search input */}
        <div>
          <label className="text-xs font-bold text-gray-700 uppercase tracking-wide block mb-2">
            {L('Search your location', 'లొకేషన్ వెతకండి')}
          </label>
          <p className="text-[11px] text-gray-500 mb-2">
            {L('Type any city, town or village in AP / Telangana', 'ఆంధ్రప్రదేశ్ / తెలంగాణలో ఏ పట్టణమైనా టైప్ చేయండి')}
          </p>
          <LocationSearch
            placeholder={L('e.g. Visakhapatnam, Hyderabad, Eluru...', 'ఉదా. విశాఖపట్నం, హైదరాబాద్, ఏలూరు...')}
            onSelect={(lat, lng, name) => onSet(lat, lng, name)}
          />
        </div>

        <button
          onClick={onClose}
          className="w-full text-sm text-gray-500 py-2"
        >
          {L('Skip for now', 'తర్వాత చేస్తాను')}
        </button>
      </div>
    </div>
  )
}

/* ─── Demand intent banner ──────────────────────────────────── */
function DemandIntentBanner() {
  const { L } = useLang()
  const { consumer, openAuth } = useConsumerAuth()
  const [open, setOpen] = useState(false)
  const [crop, setCrop] = useState('')
  const [qty, setQty] = useState('')
  const [date, setDate] = useState('')
  const [location, setLocation] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')

  // Pre-fill name/phone from the logged-in consumer once known, so their raised
  // intent is tied to (and appears under) their account on the My Intents page.
  useEffect(() => {
    if (consumer) {
      setName((n) => n || consumer.name || '')
      setPhone((p) => p || consumer.phone || '')
    }
  }, [consumer])

  const handleSubmit = async () => {
    // Raising an intent requires a logged-in consumer so it's tied to their
    // account (and appears on My Intents). Prompt login instead of inserting.
    if (!consumer) {
      openAuth()
      return
    }
    if (!crop.trim() || !name.trim() || !phone.trim()) {
      setError(L('Please fill crop name, your name, and phone number.', 'పంట పేరు, మీ పేరు, ఫోన్ నంబర్ నింపండి.'))
      return
    }
    // The min= on the input only guards the picker; a typed date can still be past.
    if (isPastDate(date)) {
      setError(L('Needed-by date cannot be in the past.', 'కావలసిన తేదీ గతంలో ఉండకూడదు.'))
      return
    }
    setLoading(true)
    setError('')
    // Posted through the server (security fix, 2026-11-04): buyers' phones and
    // locations are no longer public, and who asked comes from the login.
    const r = await fetch('/api/consumer/intents', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        crop_name: crop.trim(),
        quantity_kg: qty ? Number(qty) : null,
        needed_by_date: date || null,
        delivery_location: location.trim() || null,
        requester_name: name.trim(),
        requester_phone: phone.trim(),
        region_slug: intentRegionSlug(),
      }),
    }).catch(() => null)
    setLoading(false)
    if (!r || !r.ok) {
      const j = r ? await r.json().catch(() => null) : null
      setError(j?.error ?? L('Could not post your request. Please try again.', 'మీ అభ్యర్థన పంపలేకపోయాం. మళ్లీ ప్రయత్నించండి.'))
      return
    }
    setSubmitted(true)
  }

  return (
    <div className="max-w-3xl mx-auto px-4 mt-10 mb-4">
      <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4">
        <div className="flex items-start gap-3">
          <span className="text-2xl">📣</span>
          <div className="flex-1 min-w-0">
            <h3 className="font-extrabold text-amber-900 text-base leading-tight">
              {L('Raise a Demand Intent', 'డిమాండ్ నమోదు')}
            </h3>
            <p className="text-amber-700 text-sm mt-1 leading-snug">
              {L("Let local farmers know what you need — they'll reach out when available.", 'స్థానిక రైతులకు మీకు ఏమి కావాలో తెలియజేయండి')}
            </p>
          </div>
        </div>

        {!open && !submitted && (
          <div className="mt-4 space-y-2">
            <button
              onClick={() => setOpen(true)}
              className="w-full bg-amber-600 text-white font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2"
            >
              <span className="text-lg leading-none">+</span>
              {L('Raise Intent', 'డిమాండ్ నమోదు')}
            </button>
            {consumer && (
              <Link
                href="/consumer/intents"
                className="w-full block text-center text-amber-800 font-semibold text-sm py-2.5 rounded-xl border-2 border-amber-300 active:bg-amber-100"
              >
                📋 {L('My raised intents', 'నా డిమాండ్‌లు')}
              </Link>
            )}
          </div>
        )}

        {submitted && (
          <div className="mt-4 text-center py-3">
            <p className="text-green-700 font-bold text-base">{L('✓ Intent raised!', 'నమోదైంది!')}</p>
            <p className="text-green-600 text-sm mt-1">
              {L('Farmers in your area will be notified.', 'మీ ప్రాంతంలోని రైతులకు తెలియజేస్తాము.')}
            </p>
            <Link href="/consumer/intents" className="inline-block mt-2 text-amber-800 font-semibold text-sm underline">
              {L('View my intents →', 'నా డిమాండ్‌లు చూడండి →')}
            </Link>
          </div>
        )}

        {open && !submitted && (
          <div className="mt-4 space-y-3">
            <input
              type="text"
              placeholder={L('Crop name * (e.g. Tomato', 'టమాటా)')}
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              className="w-full border border-amber-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-amber-500 focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-amber-800 mb-1 ml-1">
                  {L('Quantity (kg)', 'పరిమాణం')}
                </label>
                <input
                  type="number"
                  placeholder={L('e.g. 5', 'ఉదా. 5')}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full min-w-0 border border-amber-200 rounded-xl px-3 py-3 text-sm text-gray-800 bg-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-amber-800 mb-1 ml-1">
                  {L('Needed by', 'కావలసిన తేదీ')}
                </label>
                <input
                  type="date"
                  value={date}
                  min={todayInIndia()}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-w-0 border border-amber-200 rounded-xl px-3 py-3 text-sm text-gray-800 bg-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
            <input
              type="text"
              placeholder={L('Delivery location', 'డెలివరీ స్థలం')}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full border border-amber-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-amber-500 focus:outline-none"
            />
            <input
              type="text"
              placeholder={L('Your name *', 'మీ పేరు')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-amber-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-amber-500 focus:outline-none"
            />
            <input
              type="tel"
              placeholder={L('Your WhatsApp number *', 'మీ వాట్సాప్ నంబర్')}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full border border-amber-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-amber-500 focus:outline-none"
            />

            {error && (
              <p className="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{error}</p>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => { setOpen(false); setError('') }}
                className="flex-1 border-2 border-gray-300 text-gray-600 font-semibold py-3 rounded-xl text-sm"
              >
                {L('Cancel', 'రద్దు')}
              </button>
              <button
                onClick={handleSubmit}
                disabled={loading}
                className="flex-1 bg-amber-600 text-white font-bold py-3 rounded-xl text-sm disabled:opacity-50"
              >
                {loading ? L('Submitting...', 'నమోదు అవుతోంది') : L('Submit', 'నమోదు')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

