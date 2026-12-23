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
import { formatHarvestDate, nextHarvestDate } from '@/lib/harvestSchedule'
import PreorderConfirm from '@/components/consumer/PreorderConfirm'
import { CONSUMER_VISIBLE_STATUSES } from '@/lib/produceStatus'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { normalizeStep, stepUp, stepDown, formatQty } from '@/lib/saleStep'
import ProduceReviewsModal from '@/components/consumer/ProduceReviewsModal'
import { coverImageUrl } from '@/lib/productShare'
import ImageViewer from '@/components/ImageViewer'
import ProductDetail, { ProductLoading, ProductMissing } from '@/components/consumer/ProductDetail'
import { deliveryNotes } from '@/lib/productDelivery'

// Per-harvest product page. Unlike /consumer/produce/[id] (which is keyed on the
// produce template and shows the *latest* harvest), this page is keyed on ONE
// harvest — so two harvests of the same produce (fresh vs pre-book) are two
// separate, independently-orderable products. The harvest carries the pick
// date/time, shelf life and its own stock; everything else (price tiers, photos,
// description, quality, farmer) is inherited from the produce_listing template.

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

// The farmer an aggregator's harvest came from. Contact record, not an account.
type SourceFarmer = {
  name: string
  village?: string | null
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
  image_url?: string | null
  image_urls?: string[] | null
  brix?: number | null
  soil_ph?: number | null
  pesticide_result?: string | null
  how_we_grow?: string | null
  translations?: unknown
  video_url?: string | null
  shelf_life_days?: number | null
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
  // Availability window + harvesting cadence — what lets a spent pick say when
  // the next one is due (src/lib/harvestSchedule.ts).
  availability_from?: string | null
  availability_to?: string | null
  harvest_frequency?: string | null
  harvest_frequency_count?: number | null
}

type Harvest = {
  id: string
  produce_listing_id: string
  harvested_at: string
  shelf_life_days?: number | null
  stock_qty?: number | null
  unit?: string | null
  paused?: boolean | null
  source_farmer?: SourceFarmer | null
}


export default function HarvestDetailPage() {
  const params = useParams<{ harvestId: string }>()
  const harvestId = params?.harvestId
  const { lang, L } = useLang()
  const { cart, addItem, setQty } = useCart()

  const [harvest, setHarvest] = useState<Harvest | null>(null)
  const [item, setItem] = useState<Listing | null>(null)
  const [farmer, setFarmer] = useState<Farmer | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [liveStock, setLiveStock] = useState<number | null>(null)
  const [stockMsg, setStockMsg] = useState('')
  // Open while the buyer decides whether to wait for the next harvest.
  const [askPreorder, setAskPreorder] = useState(false)
  const [adding, setAdding] = useState(false)
  const [showReviews, setShowReviews] = useState(false)

  // Tapping a photo opens it full-screen with pinch / double-tap zoom.
  const [viewerAt, setViewerAt] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (!harvestId) return
    setLoading(true)
    const { data: h } = await supabase
      .from('harvests')
      .select('id, produce_listing_id, harvested_at, shelf_life_days, stock_qty, unit, paused, source_farmer:source_farmers(name, village)')
      .eq('id', harvestId)
      .maybeSingle()
    // A paused harvest is off the market — treat a direct link to it (a shared
    // URL, a stale tab) exactly like a harvest that no longer exists.
    if (!h || (h as unknown as Harvest).paused) { setNotFound(true); setLoading(false); return }
    setHarvest(h as unknown as Harvest)
    setLiveStock((h as unknown as Harvest).stock_qty ?? null)

    const { data: l } = await supabase
      .from('produce_listings')
      .select('*')
      .eq('id', (h as unknown as Harvest).produce_listing_id)
      .maybeSingle()
    // The template must exist and not be taken down. 'sold_out' is allowed
    // through: it only describes the template's own loose stock, and this
    // harvest carries its own stock_qty — a farmer can be out of the former
    // while this pick still has kilos left. The CTA below reads liveStock, so
    // an actually-empty harvest still shows "Out of stock".
    // Wholesale-only produce is not for household buyers (wholesaleVisibility.ts).
    if (!l || !isRetailVisible(l) || !CONSUMER_VISIBLE_STATUSES.includes((l as Listing).status as 'available')) {
      setNotFound(true); setLoading(false); return
    }
    setItem(l as Listing)

    // Explicit columns, never '*': `farmers` carries password_hash, the
    // activation code and the legacy bank columns, and this response is
    // world-readable.
    const { data: f, checked: visChecked } = await readWithSellingUntil((withVis) => supabase
      .from('farmers')
      .select(`id, name, village, slug, method, pickup_locations, pickup_slots, account_type, photo_url${withVis ? ', selling_until' : ''}`)
      .eq('id', (l as Listing).farmer_id)
      .maybeSingle())
    // An aggregator without a live Selling plan is hidden from buyers
    // (src/lib/sellerVisibility.ts).
    if (visChecked && f && !sellerOpen(f as unknown as SellerVis)) { setItem(null); setNotFound(true); setLoading(false); return }
    setFarmer((f as unknown as Farmer) ?? null)
    setLoading(false)
  }, [harvestId])

  useEffect(() => { void load() }, [load])

  if (loading) return <ProductLoading />
  if (notFound || !item || !harvest) return <ProductMissing />

  const unit = harvest.unit || item.unit || 'kg'
  // Smallest quantity this produce sells in (250 g mirchi, 1 kg rice).
  const saleStep = normalizeStep(item.sale_step, unit)
  // Display only. `unit` itself stays exactly as stored — it travels into the
  // cart and then the order row, so a Telugu string there would corrupt data.
  const unitLabel = localizeUnit(unit, lang)
  const gallery = (item.image_urls && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []))
    .filter(Boolean) as string[]
  const farmerHref = farmer ? `/farmer/${farmer.slug}` : '#'
  const sourceFarmer = harvest.source_farmer ?? null
  // A real, active seller is enough to buy from — their phone is no longer
  // public (security fix, 2026-11-04), so it can't be the test any more.
  const canAdd = !!farmer
  // Local only / Transportable across AP & TG (2026-11-05): from beyond the
  // farmer's radius, transportable produce comes by their courier for the
  // state's charge — the same rule as the home grid (src/lib/retailReach.ts).
  const reach = item ? reachFor(item as { retail_reach?: unknown; retail_transport_rates?: unknown; delivery_radius_km?: unknown }, farmer ? farmerCoords(farmer) : null, readSavedBuyer()) : null
  const transport = reach?.kind === 'transport' ? { charge: reach.charge } : null
  const inCart = cart[harvest.id]
  // This PICK is spent. The produce is not: the farmer harvests it again, so the
  // page offers to wait for that instead of dead-ending on "Out of stock".
  const isOutOfStock = liveStock !== null && liveStock <= 0
  // A pre-order draws on no stock, so nothing caps its quantity.
  const stockCap = inCart?.preorder === true ? null : liveStock
  const atMax = stockCap !== null && inCart != null && inCart.qty >= stockCap
  const nextHarvestAt = nextHarvestDate({
    lastHarvestedAt: harvest.harvested_at,
    frequency: item.harvest_frequency,
    frequencyCount: item.harvest_frequency_count,
    availabilityTo: item.availability_to,
  })
  const nextHarvestLabel = formatHarvestDate(nextHarvestAt)

  // Freshness comes from THIS harvest, falling back to the template's shelf life.
  const harvestShelf = harvest.shelf_life_days ?? item.shelf_life_days ?? null

  const doAdd = async (preorder = false) => {
    if (!farmer) return
    setAdding(true); setStockMsg('')
    // Re-read this harvest's own stock so we never add past what's left.
    const { data } = await supabase.from('harvests').select('stock_qty').eq('id', harvest.id).single()
    const fresh = data?.stock_qty ?? null
    if (fresh !== null) setLiveStock(fresh)
    setAdding(false)
    // A pre-order is not drawn from this pick, so its stock says nothing here.
    if (fresh !== null && !preorder) {
      if (fresh <= 0) { setStockMsg(L('Out of stock', 'అయిపోయింది')); return }
      const curQty = inCart?.qty ?? 0
      if (curQty >= fresh) { setStockMsg(`${L('Maximum available', 'గరిష్ట పరిమాణం')}: ${formatQty(fresh)} ${unitLabel}`); return }
    }
    addItem({
      listingId: item.id,
      // The cart still keys the line by this harvest — that is what keeps one
      // line per pick, and what lets this page see its own line in the cart.
      // What a pre-order must NOT carry is the freshness of a pick it will not
      // be filled from: "harvested 3 days ago, eat within 2" is a lie about
      // produce that has not been picked yet. The ORDER's harvest link is
      // dropped server-side for the same reason (see /api/orders/place).
      harvestId: harvest.id,
      ...(preorder ? {} : {
        harvestedAt: harvest.harvested_at,
        shelfLifeDays: harvestShelf ?? undefined,
      }),
      name: item.name,
      variety: item.variety ?? undefined,
      emoji: item.emoji ?? undefined,
      unit,
      // undefined, not 0: stockQty caps the line, and a pre-order has no cap.
      stockQty: preorder ? undefined : (fresh != null ? fresh : (harvest.stock_qty ?? undefined)),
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
      setStockMsg(`${L('Maximum available', 'గరిష్ట పరిమాణం')}: ${formatQty(liveStock)} ${unitLabel}`); return
    }
    setStockMsg('')
    setQty(harvest.id, stepUp(inCart.qty, saleStep, stockCap))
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
        grower={sourceFarmer}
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
              ? L(`This pick is finished. Next harvest around ${nextHarvestLabel}`, `ఈ కోత అయిపోయింది. తదుపరి కోత సుమారు ${nextHarvestLabel}`)
              : L('This pick is finished. Waiting for the next harvest', 'ఈ కోత అయిపోయింది. తదుపరి కోత కోసం వేచి ఉంది') }
          : liveStock != null ? { out: false, text: `${formatQty(liveStock)} ${unitLabel} ${L('left', 'మిగిలి ఉంది')}` } : null}
        delivery={deliveryNotes(item as Parameters<typeof deliveryNotes>[0], reach, L)}
        harvest={{ at: harvest.harvested_at, shelf: harvestShelf }}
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
          onQty: (n) => { setQty(harvest.id, n); setStockMsg('') },
          onDec: () => { if (inCart) setQty(harvest.id, stepDown(inCart.qty, saleStep)); setStockMsg('') },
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
