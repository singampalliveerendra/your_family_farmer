'use client'

import { addPriceTag, cartPackFields, packPriceTag } from '@/lib/packPricing'
import { buyMoreTiers } from '@/lib/priceTiers'
import { reachFor, type Reachability } from '@/lib/retailReach'
import { useSavedBuyer } from '@/lib/savedBuyer'
import { farmerCoords } from '@/lib/location'
import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { supabase } from '@/lib/supabase'
import { useLang } from '@/lib/LanguageContext'
import { SellerTermsGate } from '@/components/TermsParts'
import { localizeText } from '@/lib/textTranslations'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { formatQty, normalizeStep, stepDown, stepUp } from '@/lib/saleStep'
import { CART_CARD, CART_INPUT, CartAlert, LeafIcon, PinIcon, TruckIcon } from '@/components/consumer/CartParts'
import { CalendarIcon, ORDER_DANGER, ORDER_PLAIN, ORDER_PRIMARY, OrderLine, OrderTag } from '@/components/consumer/OrderParts'
import { EmptyNote } from '@/components/farmer/ProfileParts'
import { useCart, EditableQty } from '@/components/consumer/Cart'
import { normalizePickupSchedule } from '@/lib/pickup-slots'
import { isSoldOutWithHarvests } from '@/lib/produceStatus'

type Produce = {
  // Local only / Transportable across AP & TG (2026-11-05).
  retail_reach?: string | null
  retail_transport_rates?: unknown
  id: string
  name: string
  variety?: string
  emoji?: string
  method?: string
  status: string
  price_tier_1_qty?: number
  price_tier_1_price?: number
  price_tier_2_qty?: number
  price_tier_2_price?: number
  price_tier_3_qty?: number
  price_tier_3_price?: number
  unit?: string | null
  sale_step?: number | null
  stock_qty?: number
  brix?: number
  pesticide_result?: string
  soil_ph?: number
  how_we_grow?: string
  translations?: unknown
  shelf_life_days?: number
  available_to?: string
  description?: string
  image_url?: string
  image_urls?: string[] | null
  delivery_mode?: string | null
  delivery_charge?: number | null
  delivery_radius_km?: number | null
}

type Farmer = {
  id?: string
  name?: string
  phone?: string
  village?: string
  slug?: string
  pickup_locations?: string[] | null
  pickup_slots?: unknown
  upi_id?: string | null
}

const EMOJI_OPTIONS = ['🍅', '🍌', '🥭', '🫑', '🥬', '🍆', '🥕', '🌽', '🧅', '🧄', '🥦', '🌿', '🍓', '🫒', '🌾']
const STATUS_OPTIONS = ['available', 'coming_soon']

type ReviewSummary = { avg: number; count: number; latest: { name: string; text: string | null; stars: number } | null }

export default function ProduceTab({
  farmer,
  produce,
  produceReviews,
  isEditMode = false,
}: {
  farmer: Record<string, unknown>
  produce: Record<string, unknown>[]
  produceReviews?: Record<string, ReviewSummary>
  isEditMode?: boolean
}) {
  const { tx, L } = useLang()
  const f = farmer as Farmer
  const { addItem } = useCart()
  // The buyer's saved location → transportable produce shows its charge and
  // goes into the cart by the farmer's courier (same rule as the home grid).
  const buyer = useSavedBuyer()
  const farmPoint = (farmer.area as { lat: number; lng: number } | null | undefined) ?? farmerCoords(f as Parameters<typeof farmerCoords>[0])
  const reachOf = (item: Produce) => reachFor(item, farmPoint, buyer)
  const transportOf = (item: Produce) => { const r = reachOf(item); return r.kind === 'transport' && buyer?.state ? { transportCharge: r.charge, transportState: buyer.state } : {} }
  const [listings, setListings] = useState<Produce[]>(produce as Produce[])

  // Stock of every unpaused pick, per listing. A produce that has harvests is
  // sold out when THEY are spent, whatever the listing's own stock_qty still
  // says — orders decrement the harvest row, so the template's number goes
  // stale and would otherwise keep a spent crop on the buyable shelf.
  // Best-effort: no harvests table, or none logged, and each produce simply
  // judges itself by its own stock as before.
  const [harvestsByListing, setHarvestsByListing] = useState<Record<string, Array<{ stock_qty: number | null }>>>({})
  useEffect(() => {
    const ids = listings.map((p) => p.id)
    if (!ids.length) return
    let cancelled = false
    ;(async () => {
      try {
        const { data } = await supabase
          .from('harvests')
          .select('produce_listing_id, stock_qty')
          .in('produce_listing_id', ids)
          .eq('paused', false)
        if (cancelled) return
        const map: Record<string, Array<{ stock_qty: number | null }>> = {}
        for (const h of (data ?? []) as Array<{ produce_listing_id: string; stock_qty: number | null }>) {
          ;(map[h.produce_listing_id] ??= []).push({ stock_qty: h.stock_qty ?? null })
        }
        setHarvestsByListing(map)
      } catch { /* harvests table not present yet */ }
    })()
    return () => { cancelled = true }
  }, [listings])

  // Sold out is its own shelf rather than a filter: dropping those rows made a
  // farmer who had sold their whole crop look like they grow nothing at all.
  // They render below the buyable ones with no Add button.
  const isSoldOut = (p: Produce) => isSoldOutWithHarvests(p, harvestsByListing[p.id] ?? [])
  const sellable = listings.filter((p) => p.status === 'available' || p.status === 'sold_out')
  const available = sellable.filter((p) => !isSoldOut(p))
  const soldOut = sellable.filter((p) => isSoldOut(p))
  const comingSoon = listings.filter((p) => p.status === 'coming_soon')

  const handleProduceAdded = (newItem: Produce) => {
    setListings((prev) => [newItem, ...prev])
  }

  const handleDelete = async (id: string) => {
    if (!confirm(L('Are you sure?', 'మీరు నిశ్చితంగా ఉన్నారా?'))) return
    // Through the owner-checked route (security fix, 2026-11-04).
    const r = await fetch(`/api/farmer/listings/${id}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => null)
    if (!r || !r.ok) {
      const j = r ? await r.json().catch(() => null) : null
      alert(j?.error ?? L('Could not delete. Please try again.', 'తొలగించలేకపోయాం. మళ్లీ ప్రయత్నించండి.'))
      return
    }
    setListings((prev) => prev.filter((p) => p.id !== id))
  }

  const farmerCartInfo = {
    farmerId: f.id ?? '',
    farmerName: f.name ?? '',
    farmerPhone: f.phone ?? '',
    farmerVillage: f.village ?? '',
    farmerSlug: f.slug ?? '',
    farmerPickupLocations: Array.isArray(f.pickup_locations) ? f.pickup_locations : [],
    farmerPickupSlots: normalizePickupSchedule(f.pickup_slots, Array.isArray(f.pickup_locations) ? f.pickup_locations : []),
    farmerUpiId: f.upi_id ?? undefined,
  }

  return (
    <div className="space-y-6">
      {available.length > 0 && (
        <Shelf title={tx.availableNow} count={available.length}>
            {available.map((item) => (
              <ProduceCard
                key={item.id}
                item={item}
                review={produceReviews?.[item.id]}
                reach={reachOf(item)}
                onAddToCart={() => addItem({
                  listingId: item.id,
                  name: item.name,
                  variety: item.variety,
                  emoji: item.emoji,
                  pricePerKg: item.price_tier_1_price,
                  // Sold in packs (2026-11-10): pack size/price/tiers, and the step = one pack.
                  // The farmer's step (1/2 kg…): this page used to add a whole kilo.
                  saleStep: item.sale_step ?? undefined,
                  ...cartPackFields(item as Parameters<typeof cartPackFields>[0]),
                  priceTier1Qty: item.price_tier_1_qty,
                  priceTier1Price: item.price_tier_1_price,
                  priceTier2Qty: item.price_tier_2_qty,
                  priceTier2Price: item.price_tier_2_price,
                  priceTier3Price: item.price_tier_3_price,
                  unit: item.unit ?? undefined,
                  stockQty: item.stock_qty,
                  ...farmerCartInfo,
                  ...transportOf(item),
                })}
                onDelete={isEditMode ? () => handleDelete(item.id) : undefined}
              />
            ))}
        </Shelf>
      )}

      {soldOut.length > 0 && (
        <Shelf title={L('Sold out', 'అయిపోయింది')} count={soldOut.length}>
            {soldOut.map((item) => (
              // No onAddToCart → the card renders without an Add button; Delete
              // still shows in edit mode so the farmer can clear old produce.
              <ProduceCard
                key={item.id}
                item={item}
                review={produceReviews?.[item.id]}
                soldOut
                onDelete={isEditMode ? () => handleDelete(item.id) : undefined}
              />
            ))}
        </Shelf>
      )}

      {comingSoon.length > 0 && (
        <Shelf title={tx.comingSoon} count={comingSoon.length}>
            {comingSoon.map((item) => (
              <ComingSoonCard
                key={item.id}
                item={item}
                farmerId={f.id ?? ''}
                onDelete={isEditMode ? () => handleDelete(item.id) : undefined}
              />
            ))}
        </Shelf>
      )}

      {listings.length === 0 && (
        <EmptyNote>{tx.noProduceListed}</EmptyNote>
      )}

      {isEditMode && f.id && (
        <AddProduceForm farmerId={f.id} onAdded={handleProduceAdded} />
      )}
    </div>
  )
}

function Shelf({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="gg-serif text-[19px] font-semibold text-gg-primary leading-tight">
        {title} <span className="font-sans text-[14px] font-normal text-gg-muted">({count})</span>
      </h2>
      {children}
    </section>
  )
}

function AddProduceForm({ farmerId, onAdded }: { farmerId: string; onAdded: (item: Produce) => void }) {
  const { L } = useLang()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [variety, setVariety] = useState('')
  const [emoji, setEmoji] = useState('🌿')
  const [status, setStatus] = useState<'available' | 'coming_soon'>('available')
  const [price, setPrice] = useState('')
  const [stock, setStock] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')

  const reset = () => {
    setName(''); setVariety(''); setEmoji('🌿'); setStatus('available')
    setPrice(''); setStock(''); setSuccess(false); setError('')
  }

  const handleSubmit = async () => {
    if (!name.trim()) return
    setLoading(true)
    setError('')

    // The owner comes from the login on the server, never this payload.
    const payload: Record<string, unknown> = {
      name: name.trim(),
      emoji,
      status,
      method: 'Natural',
    }
    if (variety.trim()) payload.variety = variety.trim()
    if (price) payload.price_tier_1_price = Number(price)
    if (stock) payload.stock_qty = Number(stock)

    const r = await fetch('/api/farmer/listings', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload }),
    }).catch(() => null)
    const j = r ? await r.json().catch(() => null) : null
    const data = r?.ok ? j?.listing : null
    const insertError = data ? null : { message: j?.error as string | undefined }
    setLoading(false)
    if (!insertError && data) {
      onAdded(data as Produce)
      setSuccess(true)
      setTimeout(() => { reset(); setOpen(false) }, 1500)
    } else {
      setError(insertError?.message ?? L('Could not add the harvest. Please try again.', 'హార్వెస్ట్ జోడించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full min-h-[52px] border-2 border-dashed border-gg-line rounded-2xl text-gg-primary text-[15px] font-semibold flex items-center justify-center gap-2 active:bg-gg-surface-low"
      >
        <span className="text-lg">+</span> {L('Add your harvest', 'మీ కోత చేర్చండి')}
      </button>
    )
  }

  return (
    <SellerTermsGate sellerId={farmerId} onClose={() => setOpen(false)}>
    <div className={`${CART_CARD} p-4 space-y-4`}>
      <div className="flex items-center justify-between">
        <h3 className="gg-serif text-[17px] font-semibold text-gg-primary">{L('Add harvest', 'కోత చేర్చండి')}</h3>
        <button onClick={() => { reset(); setOpen(false) }} aria-label={L('Close', 'మూసివేయి')} className="w-11 h-11 -my-2 -mr-2 text-gg-muted text-2xl leading-none">×</button>
      </div>

      {/* Emoji picker */}
      <div>
        <p className="text-[13px] text-gg-muted mb-2">{L('Pick an icon', 'ఐకాన్ ఎంచుకోండి')}</p>
        <div className="flex flex-wrap gap-2">
          {EMOJI_OPTIONS.map((e) => (
            <button
              key={e}
              onClick={() => setEmoji(e)}
              className={`w-11 h-11 rounded-xl text-xl flex items-center justify-center ${emoji === e ? 'bg-gg-sage ring-2 ring-gg-primary' : 'bg-gg-surface-low'}`}
            >
              {e}
            </button>
          ))}
        </div>
      </div>

      {/* Name + variety */}
      <div className="space-y-2">
        <input
          type="text"
          placeholder={L('Harvest name', 'కోత పేరు (e.g. Papaya)')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={CART_INPUT}
        />
        <input
          type="text"
          placeholder={L('Variety (optional)', 'రకం')}
          value={variety}
          onChange={(e) => setVariety(e.target.value)}
          className={CART_INPUT}
        />
      </div>

      {/* Price + stock */}
      <div className="grid grid-cols-2 gap-2">
        <input
          type="number"
          placeholder={L('Price / kg (₹)', 'ధర / కేజీ (₹)')}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className={CART_INPUT}
        />
        <input
          type="number"
          placeholder={L('Stock (kg)', 'నిల్వ')}
          value={stock}
          onChange={(e) => setStock(e.target.value)}
          className={CART_INPUT}
        />
      </div>

      {/* Status */}
      <div className="flex gap-2">
        {STATUS_OPTIONS.map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s as 'available' | 'coming_soon')}
            className={`flex-1 min-h-[44px] rounded-xl text-[13px] font-semibold ${
              status === s
                ? 'bg-gg-primary text-white'
                : 'bg-gg-surface-mid text-gg-muted'
            }`}
          >
            {s === 'available' ? L('Available now', 'అందుబాటులో') : L('Coming soon', 'త్వరలో')}
          </button>
        ))}
      </div>

      {error && (
        <CartAlert>{error}</CartAlert>
      )}

      {success ? (
        <p className="text-center text-[14px] text-gg-success font-semibold py-1">
          {L('✓ Added successfully!', 'చేర్చబడింది!')}
        </p>
      ) : (
        <button
          onClick={handleSubmit}
          disabled={loading || !name.trim()}
          className={ORDER_PRIMARY}
        >
          {loading ? L('Adding...', 'చేరుస్తోంది') : L('Add harvest', 'కోత చేర్చండి')}
        </button>
      )}
    </div>
    </SellerTermsGate>
  )
}

// Tapping the photo, name or text opens the full product page. The description
// and "How we grow" are cut to two lines here because that page has them whole
// (a seller with 100+ items made this one endless).
function ProduceCard({
  item,
  review,
  onAddToCart,
  onDelete,
  soldOut = false,
  reach,
}: {
  item: Produce
  review?: ReviewSummary
  /** How this produce reaches the buyer (transport charge / pickup only). */
  reach?: Reachability
  /** Adds one step of it (1 kg, 500 g, one pack). */
  onAddToCart?: () => void
  onDelete?: () => void
  soldOut?: boolean
}) {
  const { lang, L } = useLang()
  const { cart, setQty } = useCart()
  // Once this produce is in the cart we show a − qty + stepper instead of the
  // Add button, so buyers can adjust the amount inline (cart key = item.id).
  const inCart = cart[item.id]
  const atMax = inCart?.stockQty != null && inCart.qty >= inCart.stockQty
  const step = normalizeStep(inCart?.saleStep, inCart?.unit)
  const unitLabel = localizeUnit(item.unit || 'kg', lang)
  const detailHref = `/consumer/produce/${item.id}`
  // #12 — all photos for this produce (cover first).
  const gallery = (item.image_urls && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []))
    .filter(Boolean) as string[]
  const name = localizeName(item.name, lang, item.translations)
  const price = addPriceTag(item, lang)
  const tiers = buyMoreTiers(item as Parameters<typeof buyMoreTiers>[0], unitLabel, L)
  const tierUnit = packPriceTag(item as Parameters<typeof packPriceTag>[0]) ? L('pack', 'ప్యాక్') : unitLabel
  const delivers = item.delivery_mode === 'courier' || item.delivery_mode === 'both'
  const note = 'mt-0.5 text-[13px] text-gg-muted leading-snug whitespace-pre-line break-words line-clamp-2'

  return (
    <article className={`${CART_CARD} p-3 ${soldOut ? 'opacity-75' : ''}`}>
      <div className="flex gap-3">
        <div className="relative w-24 h-24 flex-shrink-0">
          {gallery.length ? (
            // #12 — swipe to see the other photos without leaving the card.
            <div className="w-24 h-24 rounded-xl overflow-hidden bg-gg-surface-mid flex overflow-x-auto snap-x snap-mandatory scrollbar-hide">
              {gallery.map((url) => (
                <Link key={url} href={detailHref} className="snap-center shrink-0 w-24 h-24" aria-label={L('View details', 'వివరాలు చూడండి')}>
                  <Image src={url} alt="" width={96} height={96} className="w-24 h-24 object-cover" />
                </Link>
              ))}
            </div>
          ) : (
            <Link href={detailHref} aria-label={L('View details', 'వివరాలు చూడండి')} className="w-24 h-24 rounded-xl bg-gg-sage text-gg-primary flex items-center justify-center text-4xl">
              {item.emoji && item.emoji !== '🌿' ? <span aria-hidden>{item.emoji}</span> : <span className="[&>svg]:w-7 [&>svg]:h-7"><LeafIcon /></span>}
            </Link>
          )}
          {gallery.length > 1 && (
            <span className="absolute bottom-1 right-1 bg-black/60 text-white text-[11px] font-semibold px-1.5 rounded-md pointer-events-none">1/{gallery.length}</span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <Link href={detailHref} className="block">
            <h3 className="gg-serif text-[17px] font-semibold text-gg-primary leading-snug break-words">{name}</h3>
            {item.variety && <p className="text-[13px] text-gg-muted leading-snug">{localizeName(item.variety, lang, item.translations, 'variety')}</p>}
          </Link>
          {price && (
            <p className="mt-1 flex items-baseline flex-wrap gap-x-2 text-gg-primary tabular-nums">
              <span className="text-[17px] font-bold">{price.price}<span className="text-[13px] font-medium text-gg-muted"> / {price.per}</span></span>
              {/* Sold by the half kilo: the kilo price stays next to it. */}
              {price.perUnit && <span className="text-[13px] text-gg-muted">{price.perUnit}</span>}
            </p>
          )}
          {(soldOut || item.stock_qty != null || (review && review.count > 0)) && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-gg-muted">
              {review && review.count > 0 && <span><span className="text-[#f5b301]">★</span> <strong className="text-gg-primary">{review.avg}</strong> ({review.count})</span>}
              {review && review.count > 0 && (soldOut || item.stock_qty != null) && <span aria-hidden>·</span>}
              {soldOut
                ? <span className="font-semibold text-red-700">{L('Sold out', 'అయిపోయింది')}</span>
                : item.stock_qty != null && <span>{formatQty(item.stock_qty)} {unitLabel} {L('left', 'మిగిలి ఉంది')}</span>}
            </p>
          )}
        </div>
      </div>

      {(item.method || item.pesticide_result || item.soil_ph != null || item.brix) && (
        <p className="mt-3 flex flex-wrap gap-1.5">
          {item.method && <OrderTag tone="info">{item.method}</OrderTag>}
          {item.pesticide_result && <OrderTag tone="info">{item.pesticide_result}</OrderTag>}
          {item.soil_ph != null && <OrderTag tone="info">pH {item.soil_ph}</OrderTag>}
          {item.brix ? <OrderTag tone="info">BRIX {item.brix}</OrderTag> : null}
        </p>
      )}

      {(item.description || item.how_we_grow) && (
        <Link href={detailHref} className="mt-3 block space-y-2">
          {item.description && <span className={note}>{localizeText(item.description, lang, item.translations, 'description')}</span>}
          {item.how_we_grow && (
            <span className="block">
              <span className="block text-[13px] font-semibold text-gg-primary">{L('How we grow', 'మేము ఎలా పండిస్తాము')}</span>
              <span className={note}>{localizeText(item.how_we_grow, lang, item.translations, 'how_we_grow')}</span>
            </span>
          )}
        </Link>
      )}

      {review?.latest?.text && (
        <blockquote className="mt-3 bg-gg-surface-low rounded-xl px-3 py-2 text-[13px] text-gg-muted leading-snug">
          <span className="text-[#f5b301]">{'★'.repeat(Math.max(0, Math.min(5, review.latest.stars)))}</span>{' '}
          “{review.latest.text}” — {review.latest.name}
        </blockquote>
      )}

      {(delivers || reach?.kind === 'transport' || reach?.kind === 'out_of_range') && (
        <div className="mt-3 space-y-1.5">
          {delivers && (
            <OrderLine icon={<TruckIcon />}>
              {(item.delivery_charge ?? 0) > 0 ? L(`Delivery ₹${item.delivery_charge}`, `డెలివరీ ₹${item.delivery_charge}`) : L('Free delivery', 'ఉచిత డెలివరీ')}
              {item.delivery_radius_km ? L(` within ${item.delivery_radius_km} km`, ` · ${item.delivery_radius_km} కి.మీ లోపు`) : ''}
            </OrderLine>
          )}
          {reach?.kind === 'transport' && (
            <OrderLine icon={<TruckIcon />}>{reach.charge > 0 ? L(`₹${reach.charge} transport to you`, `మీకు రవాణా ₹${reach.charge}`) : L('Free transport to you', 'మీకు రవాణా ఉచితం')}</OrderLine>
          )}
          {reach?.kind === 'out_of_range' && <OrderLine icon={<PinIcon />}>{L('Pickup only for you', 'మీకు పికప్ మాత్రమే')}</OrderLine>}
        </div>
      )}

      {tiers.length > 1 && (
        <div className="mt-3 grid grid-cols-3 gap-2" aria-label={L('Buy more, save more', 'ఎక్కువ కొంటే తక్కువ ధర')}>
          {tiers.map((t) => (
            <p key={t.label} className="bg-gg-sage rounded-xl px-2.5 py-2 text-[12px] text-gg-muted leading-snug">
              {t.label}<br /><strong className="text-[14px] text-gg-primary tabular-nums">₹{t.price}</strong>/{tierUnit}
            </p>
          ))}
        </div>
      )}

      {onAddToCart && (
        inCart ? (
          <div className="mt-3 flex items-center justify-between bg-gg-sage border border-gg-line rounded-xl p-1">
            <button type="button" onClick={() => setQty(item.id, stepDown(inCart.qty, step))} aria-label={L('Decrease', 'తగ్గించు')} className="w-11 h-11 rounded-lg bg-white text-gg-primary text-2xl leading-none flex items-center justify-center active:scale-95">−</button>
            <EditableQty
              qty={inCart.qty}
              unit={localizeUnit(inCart.unit || 'kg', lang)}
              max={inCart.stockQty}
              step={step}
              onChange={(n) => setQty(item.id, n)}
              inputClassName="font-bold text-gg-primary text-base"
              unitClassName="font-bold text-gg-primary text-base"
            />
            <button type="button" onClick={() => setQty(item.id, stepUp(inCart.qty, step, inCart.stockQty))} disabled={atMax} aria-label={L('Increase', 'పెంచు')} className="w-11 h-11 rounded-lg bg-gg-primary text-white text-2xl leading-none flex items-center justify-center active:scale-95 disabled:opacity-40">+</button>
          </div>
        ) : (
          <button type="button" onClick={onAddToCart} aria-label={`${L('Add to cart', 'బుట్టకు చేర్చండి')}: ${name}`} className={`mt-3 ${ORDER_PRIMARY}`}>{L('Add to cart', 'బుట్టకు చేర్చండి')}</button>
        )
      )}
      {onDelete && <button type="button" onClick={onDelete} className={`mt-2 ${ORDER_DANGER}`}>{L('Delete', 'తొలగించు')}</button>}
    </article>
  )
}

function ComingSoonCard({ item, farmerId, onDelete }: { item: Produce; farmerId: string; onDelete?: () => void }) {
  const { tx, lang, L } = useLang()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleNotify = async () => {
    const digits = phone.replace(/\D/g, '').slice(-10)
    if (!name.trim() || digits.length !== 10) {
      setError(L('Please enter your name and a 10-digit phone number.', 'మీ పేరు, 10 అంకెల ఫోన్ నంబర్ ఇవ్వండి.'))
      return
    }
    setLoading(true)
    setError('')
    // Until 2026-12-24 this sent the produce's id as the farmer's, so the
    // database refused every request while the buyer was told it had worked.
    const { error: failed } = await supabase.from('notify_requests').insert({
      farmer_id: farmerId,
      produce_name: item.name,
      requester_name: name.trim(),
      requester_phone: digits,
    })
    setLoading(false)
    if (failed) setError(L('Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.'))
    else setSubmitted(true)
  }

  return (
    <article className={`${CART_CARD} p-4`}>
      <h3 className="gg-serif text-[17px] font-semibold text-gg-primary leading-snug break-words">{localizeName(item.name, lang, item.translations)}</h3>
      {item.available_to && (
        <div className="mt-1.5">
          <OrderLine icon={<CalendarIcon />}>{tx.expected} {new Date(item.available_to).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</OrderLine>
        </div>
      )}

      {submitted ? (
        <p role="status" className="mt-3 rounded-xl bg-gg-success-bg text-gg-on-success-bg px-3 py-3 text-center text-[14px] font-semibold">{tx.notifySuccess}</p>
      ) : (
        <div className="space-y-2 mt-3">
          <input type="text" autoComplete="name" aria-label={tx.yourName} placeholder={tx.yourName} value={name} onChange={(e) => setName(e.target.value)} className={CART_INPUT} />
          <input type="tel" autoComplete="tel" aria-label={tx.yourPhone} placeholder={tx.yourPhone} value={phone} onChange={(e) => setPhone(e.target.value)} className={CART_INPUT} />
          {error && <CartAlert>{error}</CartAlert>}
          <button type="button" onClick={handleNotify} disabled={loading} className={ORDER_PLAIN}>{loading ? tx.saving : tx.notifyMe}</button>
        </div>
      )}
      {onDelete && <button type="button" onClick={onDelete} className={`mt-2 ${ORDER_DANGER}`}>{L('Delete', 'తొలగించు')}</button>}
    </article>
  )
}
