'use client'

import { cartCargoFields } from '@/lib/courierOptions'
import { cartPackFields, addPriceTag, packPriceTag, packTierLines } from '@/lib/packPricing'
import { reachFor } from '@/lib/retailReach'
import { readSavedBuyer } from '@/lib/savedBuyer'
import { farmerCoords } from '@/lib/location'
import { useEffect, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { useCart, CartFab } from '@/components/consumer/Cart'
import { supabase } from '@/lib/supabase'
import { isRetailVisible } from '@/lib/wholesaleVisibility'
import { readWithSellingUntil, sellerOpen, type SellerVis } from '@/lib/sellerVisibility'
import { normalizePickupSchedule } from '@/lib/pickup-slots'
import { isSoldOutWithHarvests } from '@/lib/produceStatus'
import { formatHarvestDate, nextHarvestDate } from '@/lib/harvestSchedule'
import PreorderConfirm from '@/components/consumer/PreorderConfirm'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { normalizeStep, stepUp, stepDown, formatQty } from '@/lib/saleStep'
import ProduceReviewsModal from '@/components/consumer/ProduceReviewsModal'
import { coverImageUrl } from '@/lib/productShare'
import { growerLine } from '@/lib/source-farmers'
import ImageViewer from '@/components/ImageViewer'
import ProductDetail, { ProductLoading, ProductMissing } from '@/components/consumer/ProductDetail'
import { deliveryNotes } from '@/lib/productDelivery'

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
  photo_url?: string | null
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

  // Tapping a photo opens it full-screen with pinch / double-tap zoom.
  const [viewerAt, setViewerAt] = useState<number | null>(null)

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
        .select(`*, farmer:farmers!farmer_id(id, name, village, slug, method, pickup_locations, pickup_slots, account_type, photo_url${withVis ? ', selling_until' : ''})`)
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

  if (loading) return <ProductLoading />
  if (notFound || !item) return <ProductMissing />

  const unit = item.unit || 'kg'
  // Smallest quantity this produce sells in (250 g mirchi, 1 kg rice).
  const saleStep = normalizeStep(item.sale_step, unit)
  // Display only. `unit` itself stays exactly as stored — it travels into the
  // cart and then the order row, so a Telugu string there would corrupt data.
  const unitLabel = localizeUnit(unit, lang)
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
    <main className="min-h-screen bg-gg-surface pb-36">
      <ProductDetail
        item={item}
        farmer={farmer}
        farmerHref={farmerHref}
        grower={grower}
        photos={gallery}
        onOpenPhoto={setViewerAt}
        share={{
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
        price={priceTag && { price: priceTag.price, per: packTag ? `${packTag.pack} ${L('pack', 'ప్యాక్')}` : priceTag.per, perUnit: priceTag.perUnit }}
        tiers={tiers}
        tierUnit={packTag ? L('pack', 'ప్యాక్') : unitLabel}
        unitLabel={unitLabel}
        stock={isOutOfStock
          ? { out: true, text: nextHarvestLabel
              ? L(`Next harvest around ${nextHarvestLabel}`, `తదుపరి కోత సుమారు ${nextHarvestLabel}`)
              : L('Waiting for the next harvest', 'తదుపరి కోత కోసం వేచి ఉంది') }
          : liveStock != null ? { out: false, text: `${formatQty(liveStock)} ${unitLabel} ${L('left', 'మిగిలి ఉంది')}` } : null}
        delivery={deliveryNotes(item as Parameters<typeof deliveryNotes>[0], reach, L)}
        harvest={latestHarvest}
        onReviews={() => setShowReviews(true)}
        bar={{
          canAdd,
          adding,
          qty: inCart ? inCart.qty : null,
          step: saleStep,
          max: stockCap,
          atMax,
          message: stockMsg,
          // No login to add (2026-12-18): it is asked at "Place order".
          // Out of stock is a question, not a wall: ask before anything
          // reaches the cart, and only add once they have said yes.
          onAdd: () => { if (isOutOfStock) setAskPreorder(true); else void doAdd() },
          onQty: (n) => { setQty(item.id, n); setStockMsg('') },
          onDec: () => { if (inCart) setQty(item.id, stepDown(inCart.qty, saleStep)); setStockMsg('') },
          onInc: handleInc,
        }}
      />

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
