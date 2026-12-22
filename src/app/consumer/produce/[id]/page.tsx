'use client'

import { cartCargoFields } from '@/lib/courierOptions'
import { cartPackFields, addPriceTag, packPriceTag, packTierLines } from '@/lib/packPricing'
import { reachFor } from '@/lib/retailReach'
import { readSavedBuyer } from '@/lib/savedBuyer'
import { farmerCoords } from '@/lib/location'
import { useEffect, useState, useRef, useCallback } from 'react'
import Link from 'next/link'
import ViewProfilePill from '@/components/produce/ViewProfilePill'
import Image from 'next/image'
import { useParams } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { localizeText } from '@/lib/textTranslations'
import { methodLabel, categoryLabel } from '@/lib/produceLabels'
import { shownCategory } from '@/lib/produceCategory'
import LanguageToggle from '@/components/LanguageToggle'
import { useCart, CartFab, EditableQty } from '@/components/consumer/Cart'
import { BOTTOM_NAV_OFFSET } from '@/lib/bottomNav'
import { supabase } from '@/lib/supabase'
import { isRetailVisible } from '@/lib/wholesaleVisibility'
import { readWithSellingUntil, sellerOpen, type SellerVis } from '@/lib/sellerVisibility'
import { normalizePickupSchedule } from '@/lib/pickup-slots'
import { isSoldOutWithHarvests } from '@/lib/produceStatus'
import { formatHarvestDate, nextHarvestDate } from '@/lib/harvestSchedule'
import PreorderConfirm from '@/components/consumer/PreorderConfirm'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { normalizeStep, stepUp, stepDown, formatQty } from '@/lib/saleStep'
import { harvestClock } from '@/lib/harvest'
import { normalizeUrl, linkHost } from '@/lib/links'
import ProduceReviewsModal from '@/components/consumer/ProduceReviewsModal'
import ShareButton from '@/components/consumer/ShareButton'
import { coverImageUrl } from '@/lib/productShare'
import { growerLine } from '@/lib/source-farmers'
import { canDeliver, normalizeDeliveryMode } from '@/lib/fulfillment'
import BackButton from '@/components/BackButton'
import ImageViewer from '@/components/ImageViewer'

type Farmer = {
  id: string
  name: string
  village: string
  slug: string
  /** Not public since the security fix (2026-11-04) — never read here. */
  phone?: string | null
  method: string
  pickup_locations?: string[] | null
  pickup_slots?: unknown
  account_type?: string | null
}

type Listing = {
  id: string
  name: string
  variety?: string | null
  emoji?: string | null
  method?: string | null
  category?: string | null
  status: string
  description?: string | null
  unit?: string | null
  stock_qty?: number | null
  image_url?: string | null
  image_urls?: string[] | null
  brix?: number | null
  soil_ph?: number | null
  pesticide_result?: string | null
  how_we_grow?: string | null
  translations?: unknown
  video_url?: string | null
  availability_from?: string | null
  availability_to?: string | null
  harvest_frequency?: string | null
  harvest_frequency_count?: number | null
  shelf_life_days?: number | null
  harvest_date?: string | null
  rating_avg?: number | null
  review_count?: number | null
  price_tier_1_qty?: number | null
  /** Smallest sellable quantity, in this listing's unit. Null/absent = 1. */
  sale_step?: number | null
  // Retail / wholesale / both (scripts/wholesale-migration.sql); absent before it runs.
  sale_mode?: string | null
  delivery_mode?: string | null
  price_tier_1_price?: number | null
  price_tier_2_qty?: number | null
  price_tier_2_price?: number | null
  price_tier_3_price?: number | null
  farmer_id: string
  /** Aggregator listings only: which of their source farmers grows it. */
  source_farmer_id?: string | null
}

type SourceFarmer = { name: string; village: string | null }


// A Postgres `date` (or full timestamp) → short readable date, e.g. "5 Jul 2026".
function fmtDate(d?: string | null): string {
  if (!d) return ''
  const dt = new Date(d.slice(0, 10) + 'T00:00:00')
  if (isNaN(dt.getTime())) return ''
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

// Harvesting cadence + count → "Twice a week", "3 times a day", etc.
function fmtFrequency(freq?: string | null, count?: number | null, L?: (en: string, te: string) => string): string {
  if (!freq) return ''
  const tr = L ?? ((en: string) => en)
  const period = freq === 'daily' ? tr('day', 'రోజు') : tr('week', 'వారం')
  const n = count && count > 0 ? count : null
  if (!n) return freq === 'daily' ? tr('Daily', 'రోజువారీ') : tr('Weekly', 'వారానికి')
  if (n === 1) return tr('Once a', 'ఒకసారి') + ' ' + period
  if (n === 2) return tr('Twice a', 'రెండుసార్లు') + ' ' + period
  return `${n} ${tr('times a', 'సార్లు')} ${period}`
}

export default function ProduceDetailPage() {
  const params = useParams<{ id: string }>()
  const id = params?.id
  const { lang, L } = useLang()
  const { cart, addItem, setQty } = useCart()

  const [item, setItem] = useState<Listing | null>(null)
  const [farmer, setFarmer] = useState<Farmer | null>(null)
  const [sourceFarmer, setSourceFarmer] = useState<SourceFarmer | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [liveStock, setLiveStock] = useState<number | null>(null)
  const [stockMsg, setStockMsg] = useState('')
  const [adding, setAdding] = useState(false)
  const [showReviews, setShowReviews] = useState(false)
  // Latest harvest for this produce — powers the "Harvested 2 hours ago" clock.
  const [latestHarvest, setLatestHarvest] = useState<{ at: string; shelf: number | null } | null>(null)
  // Every unpaused pick's stock — the authority on whether anything is left
  // once this produce has harvests at all (see isSoldOutWithHarvests).
  const [harvestStocks, setHarvestStocks] = useState<Array<{ stock_qty: number | null }>>([])
  // Open when the buyer has tapped Add on a produce whose harvest is finished
  // and has not yet answered the "wait for the next one?" sheet.
  const [askPreorder, setAskPreorder] = useState(false)

  // Swipe gallery
  const [activeImg, setActiveImg] = useState(0)
  const galleryRef = useRef<HTMLDivElement>(null)
  // Tapping a photo opens it full-screen with pinch / double-tap zoom.
  const [viewerAt, setViewerAt] = useState<number | null>(null)
  const onGalleryScroll = () => {
    const el = galleryRef.current
    if (!el) return
    setActiveImg(Math.round(el.scrollLeft / el.clientWidth))
  }

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    // One round trip, not four: these are the links opened from WhatsApp on
    // slow 4G, and each sequential query was another ~0.4 s of spinner. The
    // farmer rides along as an embed, and the harvests only need the id, so
    // they go out at the same time.
    // Farmer columns are explicit, never '*': `farmers` carries password_hash,
    // the activation code and the legacy bank columns, and this response is
    // world-readable.
    const [{ data: lf, checked: visChecked }, harvestsRes] = await Promise.all([
      // selling_until hides an aggregator without a Selling plan; a database
      // without the column yet reads without it (sellerVisibility.ts).
      readWithSellingUntil((withVis) => supabase
        .from('produce_listings')
        .select(`*, farmer:farmers!farmer_id(id, name, village, slug, method, pickup_locations, pickup_slots, account_type${withVis ? ', selling_until' : ''})`)
        .eq('id', id)
        .maybeSingle()),
      // Every unpaused pick, newest first: the first row drives the clock, the
      // whole set decides whether this produce still has anything left.
      // Fetching only the newest one was enough for the clock but blind to
      // stock — a crop whose picks were all spent still read as buyable off
      // the template's number. Best-effort — silent if the table is absent.
      Promise.resolve(
        supabase
          .from('harvests')
          .select('harvested_at, shelf_life_days, stock_qty')
          .eq('produce_listing_id', id)
          .eq('paused', false)
          .order('harvested_at', { ascending: false }),
      ).catch(() => ({ data: null })),
    ])
    // Wholesale-only produce is not for household buyers: a direct or shared
    // link to it reads exactly like a produce that no longer exists.
    if (!lf || !isRetailVisible(lf)) { setNotFound(true); setLoading(false); return }
    const { farmer: f, ...l } = lf as Listing & { farmer: (Farmer & SellerVis) | null }
    // An aggregator without a live Selling plan: hidden from buyers, same as
    // a produce that no longer exists (src/lib/sellerVisibility.ts).
    if (visChecked && f && !sellerOpen(f)) { setNotFound(true); setLoading(false); return }
    setItem(l as Listing)
    setLiveStock((l as Listing).stock_qty ?? null)
    setFarmer(f ?? null)
    // An aggregator's listing names the farmer who grows it. Fetched on its own
    // rather than embedded in the listing query, so an environment without the
    // column only loses the "Grown by" line, never the whole page. Not awaited:
    // the page shows straight away and the line fills in a moment later.
    const sourceFarmerId = (l as Listing).source_farmer_id ?? null
    if (sourceFarmerId && f?.account_type === 'aggregator') {
      void Promise.resolve(
        supabase
          .from('source_farmers')
          .select('name, village')
          .eq('id', sourceFarmerId)
          .maybeSingle(),
      ).then(({ data: sf }) => setSourceFarmer((sf as SourceFarmer) ?? null), () => setSourceFarmer(null))
    } else {
      setSourceFarmer(null)
    }
    try {
      const rows = (harvestsRes.data ?? []) as Array<{ harvested_at: string; shelf_life_days: number | null; stock_qty: number | null }>
      setHarvestStocks(rows.map((r) => ({ stock_qty: r.stock_qty ?? null })))
      const h = rows[0]
      // Clock source, in order of preference: a logged `harvests` row, else the
      // harvest date/time set on the listing's Edit form. Shelf life falls back
      // to the listing's own value the same way.
      const listingShelf = (l as Listing).shelf_life_days ?? null
      const listingHarvestDate = (l as Listing).harvest_date ?? null
      if (h) {
        setLatestHarvest({ at: h.harvested_at, shelf: h.shelf_life_days ?? listingShelf })
      } else if (listingHarvestDate) {
        setLatestHarvest({ at: listingHarvestDate, shelf: listingShelf })
      } else {
        setLatestHarvest(null)
      }
    } catch { setLatestHarvest(null); setHarvestStocks([]) }
    setLoading(false)
  }, [id])

  useEffect(() => { void load() }, [load])

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-9 h-9 border-4 border-green-700 border-t-transparent rounded-full animate-spin" />
      </main>
    )
  }
  if (notFound || !item) {
    return (
      <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-4xl">🌱</div>
        <p className="text-gray-600 font-semibold">{L('This harvest is no longer available.', 'ఈ కోత ఇప్పుడు అందుబాటులో లేదు.')}</p>
        <Link href="/consumer" className="text-green-700 font-bold underline">{L('Back to browse', 'తిరిగి వెళ్ళండి')} →</Link>
      </main>
    )
  }

  const unit = item.unit || 'kg'
  // Smallest quantity this produce sells in (250 g mirchi, 1 kg rice).
  const saleStep = normalizeStep(item.sale_step, unit)
  // Display only. `unit` itself stays exactly as stored — it travels into the
  // cart and then the order row, so a Telugu string there would corrupt data.
  const unitLabel = localizeUnit(unit, lang)
  const emoji = item.emoji ?? '🌿'
  const method = item.method?.toLowerCase() ?? 'natural'
  const methodShort = methodLabel(method, lang)
  const gallery = (item.image_urls && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []))
    .filter(Boolean) as string[]
  const grower = growerLine(farmer?.account_type, sourceFarmer)
  const farmerHref = farmer ? `/farmer/${farmer.slug}` : '#'
  // A real, active seller is enough to buy from — their phone is no longer
  // public (security fix, 2026-11-04), so it can't be the test any more.
  const canAdd = !!farmer
  // Local only / Transportable across AP & TG (2026-11-05): from beyond the
  // farmer's radius, transportable produce comes by their courier for the
  // state's charge — the same rule as the home grid (src/lib/retailReach.ts).
  const reach = item ? reachFor(item as { retail_reach?: unknown; retail_transport_rates?: unknown; delivery_radius_km?: unknown }, farmer ? farmerCoords(farmer) : null, readSavedBuyer()) : null
  const transport = reach?.kind === 'transport' ? { charge: reach.charge } : null
  const inCart = cart[item.id]
  // Status counts alongside the number: this page can be reached for a produce
  // whose stock_qty is null but that the auto-flip already marked 'sold_out'.
  // And where the produce has logged picks, those outrank the template's number
  // entirely — orders decrement the harvest, so the template's count goes stale.
  // Nothing left of the CURRENT harvest. This is no longer a dead end: the
  // produce stays buyable as a pre-order against the farmer's next pick, so the
  // name says what it is — out of stock today — rather than "sold out", which
  // in this shop wrongly implied "and that is the end of it".
  const isOutOfStock = (liveStock !== null && liveStock <= 0) || isSoldOutWithHarvests(item, harvestStocks)
  // When the farmer's cadence gives us one, the date the next pick is due.
  const nextHarvestAt = nextHarvestDate({
    lastHarvestedAt: latestHarvest?.at ?? item.harvest_date ?? null,
    frequency: item.harvest_frequency,
    frequencyCount: item.harvest_frequency_count,
    availabilityTo: item.availability_to,
  })
  const nextHarvestLabel = formatHarvestDate(nextHarvestAt)
  // A pre-order is not drawn from stock, so nothing caps it: with liveStock at
  // 0 every quantity control below would otherwise read "you already have the
  // maximum" and refuse to go up from one step.
  const stockCap = inCart?.preorder === true ? null : liveStock
  const atMax = stockCap !== null && inCart != null && inCart.qty >= stockCap

  const doAdd = async (preorder = false) => {
    if (!farmer) return
    setAdding(true); setStockMsg('')
    const { data } = await supabase.from('produce_listings').select('stock_qty').eq('id', item.id).single()
    const fresh = data?.stock_qty ?? null
    if (fresh !== null) setLiveStock(fresh)
    setAdding(false)
    // A pre-order deliberately skips both stock guards: there is nothing left
    // to check it against, which is the whole reason the buyer was asked.
    if (fresh !== null && !preorder) {
      if (fresh <= 0) { setStockMsg(L('Out of stock', 'అయిపోయింది')); return }
      const curQty = inCart?.qty ?? 0
      if (curQty >= fresh) { setStockMsg(`${L('Maximum available', 'గరిష్ట పరిమాణం')}: ${formatQty(fresh)} ${unitLabel}`); return }
    }
    addItem({
      listingId: item.id,
      name: item.name,
      variety: item.variety ?? undefined,
      emoji: item.emoji ?? undefined,
      unit,
      // undefined, not 0: snapToStep caps a line at stockQty, so a zero here
      // would clamp the pre-order to nothing the moment it was added.
      stockQty: preorder ? undefined : (fresh != null ? fresh : (item.stock_qty ?? undefined)),
      preorder: preorder || undefined,
      preorderExpectedDate: preorder ? (nextHarvestAt ?? undefined) : undefined,
      pricePerKg: item.price_tier_1_price ?? undefined,
      saleStep: item.sale_step ?? undefined,
      // Sold in packs (2026-11-10): pack size/price/tiers, and the step = one pack.
      ...cartPackFields(item),
      // Cargo produce: its ToPay services, for the checkout's pick (2026-11-10).
      ...cartCargoFields(item as Parameters<typeof cartCargoFields>[0]),
      priceTier1Qty: item.price_tier_1_qty ?? undefined,
      priceTier1Price: item.price_tier_1_price ?? undefined,
      priceTier2Qty: item.price_tier_2_qty ?? undefined,
      priceTier2Price: item.price_tier_2_price ?? undefined,
      priceTier3Price: item.price_tier_3_price ?? undefined,
      farmerId: farmer.id,
      farmerName: farmer.name,
      farmerPhone: '',
      farmerVillage: farmer.village,
      farmerSlug: farmer.slug,
      farmerPickupLocations: farmer.pickup_locations ?? [],
      farmerPickupSlots: normalizePickupSchedule(farmer.pickup_slots, farmer.pickup_locations ?? []),
      ...(transport && readSavedBuyer()?.state ? { transportCharge: transport.charge, transportState: readSavedBuyer()!.state! } : {}),
    })
  }

  const handleInc = () => {
    if (stockCap !== null && inCart.qty >= stockCap) {
      setStockMsg(`${L('Maximum available', 'గరిష్ట పరిమాణం')}: ${formatQty(stockCap)} ${unitLabel}`); return
    }
    setStockMsg('')
    setQty(item.id, stepUp(inCart.qty, saleStep, stockCap))
  }

  // Price tiers shown as a small "buy more, save more" table.
  // Sold in packs (2026-11-10): the price of one pack, and buy-more in packs.
  const packTag = packPriceTag(item)
  const priceTag = addPriceTag(item, lang)
  const tiers: { label: string; price: number }[] = packTag ? packTierLines(item, L) : []
  if (!packTag) {
  if (item.price_tier_1_price != null) {
    tiers.push({ label: `${L('Up to', 'వరకు')} ${formatQty(item.price_tier_1_qty ?? 1)} ${unitLabel}`, price: item.price_tier_1_price })
  }
  if (item.price_tier_2_qty != null && item.price_tier_2_price != null) {
    tiers.push({ label: `${formatQty(item.price_tier_2_qty)}+ ${unitLabel}`, price: item.price_tier_2_price })
  }
  if (item.price_tier_3_price != null) {
    tiers.push({ label: `${L('Bulk', 'బల్క్')}`, price: item.price_tier_3_price })
  }
  }

  return (
    <main className="min-h-screen bg-gray-50 pb-32">
      {/* Header bar */}
      <div className="sticky top-0 z-40 bg-green-900">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center justify-between">
          <BackButton fallback="/consumer" className="!text-green-200" />
          <div className="flex items-center gap-4">
            <ShareButton
              variant="pill"
              info={{
                id: item.id,
                name: item.name,
                variety: item.variety,
                emoji: item.emoji,
                method: item.method,
                pricePerUnit: priceTag?.amount,
                unit: packTag ? `${packTag.pack} pack` : priceTag?.per ?? unit,
                farmerName: farmer?.name,
                farmerVillage: farmer?.village,
                imageUrl: coverImageUrl(item),
              }}
            />
            <LanguageToggle />
          </div>
        </div>
      </div>

      {/* Centered column so the page stays structured on desktop, not full-bleed */}
      <div className="max-w-lg mx-auto">
      {/* Gallery */}
      <div className="relative bg-white">
        {gallery.length ? (
          <>
            <div
              ref={galleryRef}
              onScroll={onGalleryScroll}
              className="flex w-full overflow-x-auto snap-x snap-mandatory scrollbar-hide"
            >
              {gallery.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setViewerAt(i)}
                  className="relative snap-center shrink-0 w-full h-72 cursor-zoom-in"
                  aria-label={L('Open photo to zoom', 'జూమ్ చేయడానికి ఫోటో తెరవండి')}
                >
                  <Image src={url} alt={item.name} fill sizes="(max-width: 640px) 100vw, 512px" className="object-cover" />
                </button>
              ))}
            </div>
            <span className="absolute bottom-7 right-3 bg-black/55 text-white text-[11px] font-semibold rounded-full px-2 py-1 pointer-events-none">
              🔍 {L('Tap to zoom', 'జూమ్ కోసం నొక్కండి')}
            </span>
            {gallery.length > 1 && (
              <div className="absolute bottom-7 left-0 right-0 flex justify-center gap-1.5 pointer-events-none drop-shadow">
                {gallery.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-all ${i === activeImg ? 'w-4 bg-white' : 'w-1.5 bg-white/70'}`} />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="w-full h-72 bg-green-50 flex items-center justify-center text-7xl">{emoji}</div>
        )}
        <span className="absolute top-3 right-3 bg-green-700 text-white text-[11px] font-bold rounded-full px-2 py-1 shadow">
          {methodShort}
        </span>
      </div>

      <div className="px-4 -mt-4 relative space-y-3">
        {/* Name + price card */}
        <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
          <h1 className="text-xl font-extrabold text-gray-900 leading-tight">{localizeName(item.name, lang, item.translations)}</h1>
          {item.variety && <p className="text-sm text-gray-500 mt-0.5">{localizeName(item.variety, lang, item.translations, 'variety')}</p>}

          {/* Farmer doesn't deliver this one — said here, not first in the cart. */}
          {transport && (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#27486a] bg-[#e5ecf3] rounded-full px-2.5 py-1">
              🚚 {['cargo', 'both'].includes(String((item as { courier_type?: unknown }).courier_type))
                // Cargo, anywhere in India (2026-11-11): ToPay, or the farmer pays.
                ? ((item as { delivery_paid_by?: unknown }).delivery_paid_by === 'farmer'
                    ? L('Sent by cargo · free delivery', 'కార్గో ద్వారా పంపుతారు · ఉచిత డెలివరీ')
                    : L('Sent by cargo · pay the cargo company on delivery (ToPay)', 'కార్గో ద్వారా పంపుతారు · డెలివరీ సమయంలో కార్గో కంపెనీకి చెల్లించండి (ToPay)'))
                : transport.charge > 0 ? L(`Delivers to you by courier · ₹${transport.charge} transport`, `కొరియర్ ద్వారా మీకు డెలివరీ · రవాణా ₹${transport.charge}`) : L('Delivers to you by courier · free transport', 'కొరియర్ ద్వారా మీకు డెలివరీ · రవాణా ఉచితం')}
            </p>
          )}
          {reach?.kind === 'out_of_range' && (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-50 rounded-full px-2.5 py-1">
              📍 {L('This farmer does not deliver to your area — pickup only', 'ఈ రైతు మీ ప్రాంతానికి డెలివరీ చేయరు — పికప్ మాత్రమే')}
            </p>
          )}
          {!canDeliver(normalizeDeliveryMode(item.delivery_mode)) && (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-gray-700 bg-gray-100 rounded-full px-2.5 py-1">
              🚶 {L('Pickup only — the farmer doesn’t deliver this', 'పికప్ మాత్రమే — రైతు దీన్ని డెలివరీ చేయరు')}
            </p>
          )}

          {/* Harvest clock — "Harvested 2 hours ago", from the latest harvest. */}
          {latestHarvest && (
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              {/* Harvest clock only — the freshness countdown is no longer
                  shown to buyers (see the consumer grid for why). */}
              <span className="inline-flex items-center gap-1 text-xs font-bold text-green-700 bg-green-50 rounded-full px-2.5 py-1">
                ⏱ {harvestClock(latestHarvest.at, L)}
              </span>
            </div>
          )}

          {(item.review_count ?? 0) > 0 && item.rating_avg != null && (
            <button onClick={() => setShowReviews(true)} className="flex items-center gap-1.5 mt-2 active:opacity-70">
              <span className="inline-flex items-center gap-0.5 bg-green-700 text-white text-xs font-bold rounded px-1.5 py-0.5">
                {item.rating_avg.toFixed(1)} ★
              </span>
              <span className="text-xs text-gray-500 underline">
                {item.review_count} {item.review_count === 1 ? L('review', 'సమీక్ష') : L('reviews', 'సమీక్షలు')}
              </span>
            </button>
          )}

          {/* Farmer Price — the price the farmer receives (USP: a major share
              goes to the farmer). The platform fee is shown separately at checkout. */}
          <div className="mt-3">
            <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">
              🧑‍🌾 {L('Farmer Price', 'రైతు ధర')}
            </p>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold text-green-800">
                {priceTag?.price ?? '—'}
              </span>
              <span className="text-sm text-gray-500">/{packTag ? `${packTag.pack} ${L('pack', 'ప్యాక్')}` : priceTag?.per ?? unitLabel}</span>
              {/* Sold by the half kilo: the kilo price stays next to it. */}
              {priceTag?.perUnit && <span className="text-sm text-gray-500">· {priceTag.perUnit}</span>}
            </div>
          </div>

          {(liveStock != null || isOutOfStock) && (
            <p className={`text-xs font-semibold mt-1 ${isOutOfStock ? 'text-amber-700' : 'text-gray-500'}`}>
              {isOutOfStock
                ? (nextHarvestLabel
                    ? L(`Next harvest around ${nextHarvestLabel}`, `తదుపరి కోత సుమారు ${nextHarvestLabel}`)
                    : L('Waiting for the next harvest', 'తదుపరి కోత కోసం వేచి ఉంది'))
                : `${formatQty(liveStock)} ${unitLabel} ${L('left', 'మిగిలి ఉంది')}`}
            </p>
          )}

          {tiers.length > 1 && (
            <div className="mt-3 border-t border-gray-100 pt-3">
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide mb-1.5">{L('Buy more, save more', 'ఎక్కువ కొంటే తక్కువ ధర')}</p>
              <div className="flex flex-wrap gap-2">
                {tiers.map((t) => (
                  <div key={t.label} className="bg-green-50 rounded-lg px-2.5 py-1.5">
                    <p className="text-xs font-bold text-green-900">₹{t.price}<span className="font-medium text-gray-500">/{packTag ? L('pack', 'ప్యాక్') : unitLabel}</span></p>
                    <p className="text-[10px] text-gray-500">{t.label}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Farmer card */}
        {farmer && (
          <Link href={farmerHref} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm flex items-center justify-between active:bg-gray-50">
            <div className="min-w-0">
              {/* An aggregator's listing is attributed to one source farmer
                  (every harvest under it inherits that farmer), so the buyer
                  sees both who sells it and who grew it. */}
              {farmer.account_type === 'aggregator' && (
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">{L('Sold by', 'అమ్మేవారు')}</p>
              )}
              <p className="text-sm font-bold text-gray-900 truncate">
                {farmer.account_type === 'aggregator' ? '🤝' : '👨‍🌾'} {farmer.name}
              </p>
              <p className="text-xs text-gray-500 truncate">{farmer.village}</p>
              {grower ? (
                <div className="mt-2.5 pt-2.5 border-t border-gray-100">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">{L('Grown by', 'పండించినవారు')}</p>
                  <p className="text-sm font-bold text-gray-900 truncate">👨‍🌾 {grower.name}</p>
                  {grower.village && <p className="text-xs text-gray-500 truncate">📍 {grower.village}</p>}
                </div>
              ) : farmer.account_type === 'aggregator' && (
                <p className="text-[11px] text-gray-500 leading-snug mt-1">
                  {L(
                    'An aggregator. Each harvest names the farmer who grew it.',
                    'ఒక సమీకరణదారు. ప్రతి కోతలో దానిని పండించిన రైతు పేరు ఉంటుంది.',
                  )}
                </p>
              )}
            </div>
            <span className="flex-shrink-0"><ViewProfilePill size="md" /></span>
          </Link>
        )}

        {/* Quality / details */}
        <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm space-y-3">
          <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">{L('Details', 'వివరాలు')}</p>
          <div className="flex flex-wrap gap-1.5">
            <span className="bg-green-100 text-green-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">{methodShort}</span>
            {categoryLabel(shownCategory(item), lang) && (
              <span className="bg-gray-100 text-gray-700 text-[11px] font-semibold px-2 py-0.5 rounded-full">{categoryLabel(shownCategory(item), lang)}</span>
            )}
            {item.pesticide_result && (
              <span className="bg-blue-100 text-blue-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">{item.pesticide_result}</span>
            )}
            {item.soil_ph != null && (
              <span className="bg-purple-100 text-purple-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">pH {item.soil_ph}</span>
            )}
            {item.brix != null && (
              <span className="bg-amber-100 text-amber-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">BRIX {item.brix}</span>
            )}
          </div>

          {(item.availability_from || item.availability_to) && (
            <div>
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">📅 {L('Available', 'అందుబాటు')}</p>
              <p className="text-sm text-gray-600 leading-snug mt-0.5">
                {[fmtDate(item.availability_from), fmtDate(item.availability_to)].filter(Boolean).join(' – ')}
              </p>
            </div>
          )}

          {/* Harvest freshness — the actual pick date/time, how fresh it still
              is, and its shelf life, so the buyer can judge freshness fully. */}
          {latestHarvest && (
            <div>
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">🌾 {L('Harvest', 'కోత')}</p>
              <p className="text-sm font-bold text-green-800 leading-snug mt-0.5">⏱ {harvestClock(latestHarvest.at, L)}</p>
              <p className="text-sm text-gray-600 leading-snug mt-0.5">
                {L('Harvest Date Time', 'కోత తేదీ సమయం')}: {new Date(latestHarvest.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
              {latestHarvest.shelf != null && (
                <p className="text-sm text-gray-600 leading-snug mt-0.5">
                  {/* The plain shelf-life figure stays — it's a useful fact
                      about the crop. Only the running countdown is dropped. */}
                  {L('Shelf life', 'తాజా')}: {latestHarvest.shelf} {L('days', 'రోజులు')}
                </p>
              )}
            </div>
          )}

          {item.harvest_frequency && (
            <div>
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">🔁 {L('Harvesting', 'కోత')}</p>
              <p className="text-sm text-gray-600 leading-snug mt-0.5">{fmtFrequency(item.harvest_frequency, item.harvest_frequency_count, L)}</p>
            </div>
          )}

          {item.how_we_grow && (
            <div>
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">🌱 {L('How we grow', 'మేము ఎలా పండిస్తాము')}</p>
              <p className="text-sm text-gray-600 leading-snug whitespace-pre-line mt-0.5">{localizeText(item.how_we_grow, lang, item.translations, 'how_we_grow')}</p>
            </div>
          )}

          {/* Farmer's video for this produce. normalizeUrl both adds the missing
              scheme and rejects anything that isn't http(s), so a pasted
              javascript: string can never become a live link on this page. */}
          {normalizeUrl(item.video_url) && (
            <div>
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">🎥 {L('Video', 'వీడియో')}</p>
              <a
                href={normalizeUrl(item.video_url)!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-1 text-sm font-semibold text-green-700 underline active:opacity-70"
              >
                {L('Watch video', 'వీడియో చూడండి')}
                {linkHost(item.video_url) && (
                  <span className="text-xs text-gray-500 no-underline">({linkHost(item.video_url)})</span>
                )}
              </a>
            </div>
          )}

          {item.description && (
            <div>
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">{L('Description', 'వివరణ')}</p>
              <p className="text-sm text-gray-600 leading-snug whitespace-pre-line mt-0.5">{localizeText(item.description, lang, item.translations, 'description')}</p>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Sticky add-to-cart bar, stacked on the bottom menu. The extra bottom
          padding is room for the menu's raised cart button, which pokes up
          into this bar. */}
      <div className="fixed left-0 right-0 z-30 bg-white border-t border-gray-200 px-4 pt-3 pb-8 max-w-lg mx-auto" style={{ bottom: BOTTOM_NAV_OFFSET }}>
        {stockMsg && (
          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 text-center mb-2">{stockMsg}</p>
        )}
        {!canAdd ? (
          <Link href={farmerHref} className="flex items-center justify-center w-full h-12 bg-green-800 text-white font-bold rounded-xl">
            {L('View farmer', 'రైతును చూడండి')}
          </Link>
        ) : !inCart ? (
          <button
            onClick={() => {
              // No login to add (2026-12-18): it is asked at "Place order".
              // Out of stock is now a question, not a wall: ask before anything
              // reaches the cart, and only add once they have said yes.
              if (isOutOfStock) { setAskPreorder(true); return }
              void doAdd()
            }}
            disabled={adding}
            className="w-full h-12 bg-green-800 active:opacity-90 text-white font-bold rounded-xl disabled:opacity-60"
          >
            {adding ? L('Checking…', 'తనిఖీ…') : L('+ Add to cart', '+ కార్ట్‌లో చేర్చు')}
          </button>
        ) : (
          <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-xl h-12 px-3">
            <button onClick={() => { setQty(item.id, stepDown(inCart.qty, saleStep)); setStockMsg('') }} className="w-9 h-9 rounded-lg bg-white border border-green-300 text-green-800 text-xl font-bold" aria-label={L('Decrease', 'తగ్గించు')}>−</button>
            <EditableQty
              qty={inCart.qty}
              step={saleStep}
              unit={unitLabel}
              max={stockCap}
              onChange={(n) => { setQty(item.id, n); setStockMsg('') }}
              inputClassName="font-extrabold text-green-900 text-base"
              unitClassName="font-extrabold text-green-900"
            />
            <button onClick={handleInc} disabled={atMax} className={`w-9 h-9 rounded-lg text-xl font-bold ${atMax ? 'bg-gray-200 text-gray-400' : 'bg-green-700 text-white'}`} aria-label={L('Increase', 'పెంచు')}>+</button>
          </div>
        )}
      </div>

      <CartFab raised />

      {viewerAt !== null && gallery.length > 0 && (
        <ImageViewer images={gallery} startIndex={viewerAt} alt={localizeName(item.name, lang, item.translations)} onClose={() => setViewerAt(null)} />
      )}

      {showReviews && (
        <ProduceReviewsModal listingId={item.id} produceName={item.name} onClose={() => setShowReviews(false)} />
      )}

      {askPreorder && (
        <PreorderConfirm
          produceName={localizeName(item.name, lang, item.translations)}
          expectedDate={nextHarvestAt}
          onConfirm={() => { setAskPreorder(false); void doAdd(true) }}
          onCancel={() => setAskPreorder(false)}
        />
      )}
    </main>
  )
}
