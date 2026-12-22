'use client'

import { addPriceTag, cartPackFields, packTierLines } from '@/lib/packPricing'
import { reachFor, type Reachability } from '@/lib/retailReach'
import { useSavedBuyer } from '@/lib/savedBuyer'
import { farmerCoords } from '@/lib/location'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { supabase } from '@/lib/supabase'
import { useLang } from '@/lib/LanguageContext'
import { localizeText } from '@/lib/textTranslations'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import { normalizeStep, stepDown, stepUp } from '@/lib/saleStep'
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
        <div>
          <div className="flex items-center gap-2 mb-3">
            <span className="bg-green-700 text-white text-xs font-bold px-3 py-1 rounded-full">
              {tx.availableNow}
            </span>
          </div>
          <div className="space-y-3">
            {available.map((item) => (
              <ProduceCard
                key={item.id}
                item={item}
                review={produceReviews?.[item.id]}
                farmerInfo={farmerCartInfo}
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
          </div>
        </div>
      )}

      {soldOut.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <span className="bg-gray-200 text-gray-600 text-xs font-bold px-3 py-1 rounded-full">
              {L('Sold out', 'అయిపోయింది')}
            </span>
          </div>
          <div className="space-y-3">
            {soldOut.map((item) => (
              // No onAddToCart → the card renders without an Add button; Delete
              // still shows in edit mode so the farmer can clear old produce.
              <ProduceCard
                key={item.id}
                item={item}
                review={produceReviews?.[item.id]}
                farmerInfo={farmerCartInfo}
                soldOut
                onDelete={isEditMode ? () => handleDelete(item.id) : undefined}
              />
            ))}
          </div>
        </div>
      )}

      {comingSoon.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <span className="bg-amber-100 text-amber-800 text-xs font-bold px-3 py-1 rounded-full">
              {tx.comingSoon}
            </span>
          </div>
          <div className="space-y-3">
            {comingSoon.map((item) => (
              <ComingSoonCard
                key={item.id}
                item={item}
                farmerId={item.id}
                onDelete={isEditMode ? () => handleDelete(item.id) : undefined}
              />
            ))}
          </div>
        </div>
      )}

      {listings.length === 0 && (
        <div className="text-center py-6 text-gray-400 text-sm">{tx.noProduceListed}</div>
      )}

      {isEditMode && f.id && (
        <AddProduceForm farmerId={f.id} onAdded={handleProduceAdded} />
      )}
    </div>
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
        className="w-full border-2 border-dashed border-green-300 rounded-xl py-4 text-green-700 text-sm font-semibold flex items-center justify-center gap-2 hover:border-green-500 hover:bg-green-50 transition-colors"
      >
        <span className="text-lg">+</span> {L('Add your harvest', 'మీ కోత చేర్చండి')}
      </button>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-gray-800 text-sm">{L('Add harvest', 'కోత చేర్చండి')}</h3>
        <button onClick={() => { reset(); setOpen(false) }} className="text-gray-400 text-lg leading-none">×</button>
      </div>

      {/* Emoji picker */}
      <div>
        <p className="text-xs text-gray-500 mb-2">{L('Pick an icon', 'ఐకాన్ ఎంచుకోండి')}</p>
        <div className="flex flex-wrap gap-2">
          {EMOJI_OPTIONS.map((e) => (
            <button
              key={e}
              onClick={() => setEmoji(e)}
              className={`w-9 h-9 rounded-lg text-xl flex items-center justify-center transition-all ${emoji === e ? 'bg-green-100 ring-2 ring-green-500' : 'bg-gray-50'}`}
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
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
        />
        <input
          type="text"
          placeholder={L('Variety (optional)', 'రకం')}
          value={variety}
          onChange={(e) => setVariety(e.target.value)}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      {/* Price + stock */}
      <div className="grid grid-cols-2 gap-2">
        <input
          type="number"
          placeholder={L('Price / kg (₹)', 'ధర / కేజీ (₹)')}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm"
        />
        <input
          type="number"
          placeholder={L('Stock (kg)', 'నిల్వ')}
          value={stock}
          onChange={(e) => setStock(e.target.value)}
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      {/* Status */}
      <div className="flex gap-2">
        {STATUS_OPTIONS.map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s as 'available' | 'coming_soon')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
              status === s
                ? s === 'available' ? 'bg-green-700 text-white' : 'bg-amber-500 text-white'
                : 'bg-gray-100 text-gray-600'
            }`}
          >
            {s === 'available' ? L('Available now', 'అందుబాటులో') : L('Coming soon', 'త్వరలో')}
          </button>
        ))}
      </div>

      {error && (
        <p className="text-center text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
      )}

      {success ? (
        <p className="text-center text-sm text-green-700 font-semibold py-1">
          {L('✓ Added successfully!', 'చేర్చబడింది!')}
        </p>
      ) : (
        <button
          onClick={handleSubmit}
          disabled={loading || !name.trim()}
          className="w-full bg-green-700 text-white text-sm font-semibold py-2.5 rounded-lg disabled:opacity-50"
        >
          {loading ? L('Adding...', 'చేరుస్తోంది') : L('Add harvest', 'కోత చేర్చండి')}
        </button>
      )}
    </div>
  )
}

type FarmerCartInfo = {
  farmerId: string
  farmerName: string
  farmerPhone: string
  farmerVillage: string
  farmerSlug: string
  farmerPickupLocations: string[]
  farmerUpiId?: string
}

function ProduceCard({
  item,
  review,
  farmerInfo,
  onAddToCart,
  onDelete,
  soldOut = false,
  reach,
}: {
  item: Produce
  review?: ReviewSummary
  farmerInfo: FarmerCartInfo
  /** How this produce reaches the buyer (transport charge / pickup only). */
  reach?: Reachability
  /** Adds one step of it (1 kg, 500 g, one pack). */
  onAddToCart?: () => void
  onDelete?: () => void
  soldOut?: boolean
}) {
  const { tx, lang, L } = useLang()
  const { cart, setQty } = useCart()
  // Once this produce is in the cart we show a − qty + stepper instead of the
  // Add button, so buyers can adjust the amount inline (cart key = item.id).
  const inCart = cart[item.id]
  const atMax = inCart?.stockQty != null && inCart.qty >= inCart.stockQty
  const step = normalizeStep(inCart?.saleStep, inCart?.unit)
  const unitLabel = localizeUnit(item.unit || 'kg', lang)
  // Tapping the photo or name opens the full produce detail page (big hero image
  // + harvest clock + reviews), the same page consumers reach from the grid.
  const detailHref = `/consumer/produce/${item.id}`
  // #12 — all photos for this produce (cover first).
  const gallery = (item.image_urls && item.image_urls.length ? item.image_urls : (item.image_url ? [item.image_url] : []))
    .filter(Boolean) as string[]

  const bgColors: Record<string, string> = {
    '🍅': 'bg-red-100', '🥬': 'bg-green-100', '🥭': 'bg-orange-100',
    '🍆': 'bg-purple-100', '🥕': 'bg-orange-100', '🌽': 'bg-yellow-100',
    '🍌': 'bg-yellow-100', '🫑': 'bg-green-100',
  }
  const emoji = item.emoji ?? '🌿'
  const bg = bgColors[emoji] ?? 'bg-green-100'

  const handleAdd = () => {
    if (!onAddToCart) return
    onAddToCart()
  }

  return (
    // Sold out dims the whole row a touch — enough to read as unavailable,
    // still legible so the buyer can see what this farmer grows.
    <div className={`bg-white rounded-xl border border-gray-100 overflow-hidden shadow-sm ${soldOut ? 'opacity-75' : ''}`}>
      <div className="flex gap-3 p-3">
        {gallery.length ? (
          // #12 — inline swipeable strip: swipe right-to-left to see the rest of
          // the photos without leaving the card; a tap opens the detail page.
          <div className="relative w-14 h-14 flex-shrink-0">
            <div className="w-14 h-14 rounded-xl overflow-hidden bg-gray-100 flex overflow-x-auto snap-x snap-mandatory scrollbar-hide">
              {gallery.map((url) => (
                <Link
                  key={url}
                  href={detailHref}
                  className="snap-center shrink-0 w-14 h-14"
                  aria-label={L('View details', 'వివరాలు చూడండి')}
                >
                  <Image src={url} alt={item.name} width={56} height={56} className="w-14 h-14 object-cover" />
                </Link>
              ))}
            </div>
            {gallery.length > 1 && (
              <span className="absolute bottom-0.5 right-0.5 bg-black/60 text-white text-[9px] font-bold px-1 rounded pointer-events-none">
                📷 {gallery.length}
              </span>
            )}
          </div>
        ) : (
          <Link href={detailHref} className={`${bg} rounded-xl w-14 h-14 flex items-center justify-center text-3xl flex-shrink-0`}>
            {emoji}
          </Link>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <Link href={detailHref} className="min-w-0">
              <h3 className="font-bold text-gray-900 text-sm hover:underline">{localizeName(item.name, lang, item.translations)}</h3>
              {item.variety && <p className="text-xs text-gray-500">{localizeName(item.variety, lang, item.translations, 'variety')}</p>}
            </Link>
            {soldOut ? (
              <span className="text-[11px] font-semibold text-red-600 bg-red-50 rounded-full px-2 py-0.5 flex-shrink-0">
                {L('Sold out', 'అయిపోయింది')}
              </span>
            ) : item.stock_qty !== undefined ? (
              <span className="text-xs text-gray-500 flex-shrink-0">{item.stock_qty} {tx.stockLeft}</span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1 mt-1.5">
            {review && review.count > 0 && (
              <span className="bg-yellow-100 text-yellow-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                ⭐ {review.avg} ({review.count})
              </span>
            )}
            {item.method && (
              <span className="bg-green-100 text-green-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">{item.method}</span>
            )}
            {item.pesticide_result && (
              <span className="bg-blue-100 text-blue-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">{item.pesticide_result}</span>
            )}
            {item.soil_ph != null && (
              <span className="bg-purple-100 text-purple-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">pH {item.soil_ph}</span>
            )}
            {item.brix && (
              <span className="bg-amber-100 text-amber-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">BRIX {item.brix}</span>
            )}
            {(item.delivery_mode === 'courier' || item.delivery_mode === 'both') && (
              <span className="bg-blue-100 text-blue-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                🛵 {(item.delivery_charge ?? 0) > 0 ? `Delivery ₹${item.delivery_charge}` : L('Free delivery', 'ఉచిత డెలివరీ')}
                {item.delivery_radius_km ? ` · ${item.delivery_radius_km}km` : ''}
              </span>
            )}
            {reach?.kind === 'transport' && (
              <span className="bg-[#e5ecf3] text-[#27486a] text-[10px] font-bold px-2 py-0.5 rounded-full">
                🚚 {reach.charge > 0 ? L(`₹${reach.charge} transport to you`, `మీకు రవాణా ₹${reach.charge}`) : L('Free transport to you', 'మీకు రవాణా ఉచితం')}
              </span>
            )}
            {reach?.kind === 'out_of_range' && (
              <span className="bg-gray-100 text-gray-600 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                📍 {L('Pickup only for you', 'మీకు పికప్ మాత్రమే')}
              </span>
            )}
          </div>
          {item.description && (
            <p className="text-xs text-gray-600 mt-2 leading-snug whitespace-pre-line">
              {localizeText(item.description, lang, item.translations, 'description')}
            </p>
          )}
          {item.how_we_grow && (
            <div className="mt-2">
              <p className="text-[10px] font-bold text-green-700 uppercase tracking-wide">🌱 {L('How we grow', 'మేము ఎలా పండిస్తాము')}</p>
              <p className="text-xs text-gray-600 leading-snug whitespace-pre-line">{localizeText(item.how_we_grow, lang, item.translations, 'how_we_grow')}</p>
            </div>
          )}
          {review?.latest?.text && (
            <div className="mt-2 bg-gray-50 rounded-lg px-2.5 py-1.5">
              <p className="text-[11px] text-gray-700 leading-snug">
                <span className="text-yellow-500">{'★'.repeat(Math.max(0, Math.min(5, review.latest.stars)))}</span>{' '}
                “{review.latest.text}”
              </p>
              <p className="text-[10px] text-gray-400 mt-0.5">— {review.latest.name}</p>
            </div>
          )}
        </div>
      </div>

      {item.price_tier_1_price && (
        <div className="border-t border-gray-100 px-3 py-2 bg-gray-50">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-700">
            {/* Sold in packs (2026-11-10): one pack's price, buy-more in packs. */}
            {packTierLines(item as Parameters<typeof packTierLines>[0], L).length > 0 ? (
              packTierLines(item as Parameters<typeof packTierLines>[0], L).map((t) => (
                <span key={t.label}>{t.label}: <strong>₹{t.price}</strong> {L('a pack', 'ఒక్కో ప్యాక్')}</span>
              ))
            ) : <>
            {item.price_tier_1_price && (
              <span>{item.price_tier_1_qty ? `1–${item.price_tier_2_qty ? item.price_tier_2_qty - 1 : item.price_tier_1_qty} ${unitLabel}` : L(`Per ${unitLabel}`, `ఒక ${unitLabel}`)}: <strong>₹{item.price_tier_1_price}</strong></span>
            )}
            {item.price_tier_2_qty && item.price_tier_2_price && (
              <span>{item.price_tier_2_qty}–{item.price_tier_3_qty ? item.price_tier_3_qty - 1 : '+'} {unitLabel}: <strong>₹{item.price_tier_2_price}</strong></span>
            )}
            {item.price_tier_3_qty && item.price_tier_3_price && (
              <span>{item.price_tier_3_qty}+ {unitLabel}: <strong>₹{item.price_tier_3_price}</strong></span>
            )}
            </>}
            {/* Sold by the half kilo: what one + costs (owner, 2026-12-22). */}
            {addPriceTag(item, lang)?.perUnit && (
              <span>{addPriceTag(item, lang)!.per}: <strong>{addPriceTag(item, lang)!.price}</strong></span>
            )}
          </div>
        </div>
      )}

      <div className="px-3 pb-3 pt-2 space-y-2">
        {soldOut && (
          <button
            disabled
            className="w-full font-bold py-3.5 rounded-xl text-base bg-gray-200 text-gray-500 cursor-not-allowed"
          >
            {L('Sold out', 'అయిపోయింది')}
          </button>
        )}
        {onAddToCart && (
          inCart ? (
            <div className="flex items-center justify-between w-full bg-green-50 border border-green-200 rounded-xl p-1.5">
              <button
                onClick={() => setQty(item.id, stepDown(inCart.qty, step))}
                aria-label={L('Decrease', 'తగ్గించు')}
                className="w-11 h-11 rounded-lg bg-white border border-green-300 text-green-800 text-2xl font-bold leading-none flex items-center justify-center active:scale-95"
              >
                −
              </button>
              <EditableQty
                qty={inCart.qty}
                unit={localizeUnit(inCart.unit || 'kg', lang)}
                max={inCart.stockQty}
                step={step}
                onChange={(n) => setQty(item.id, n)}
                inputClassName="font-extrabold text-green-900 text-base"
                unitClassName="font-extrabold text-green-900 text-base"
              />
              <button
                onClick={() => setQty(item.id, stepUp(inCart.qty, step, inCart.stockQty))}
                disabled={atMax}
                aria-label={L('Increase', 'పెంచు')}
                className="w-11 h-11 rounded-lg bg-green-700 text-white text-2xl font-bold leading-none flex items-center justify-center active:scale-95 disabled:opacity-40"
              >
                +
              </button>
            </div>
          ) : (
            <button
              onClick={handleAdd}
              className="flex items-center justify-center gap-2 w-full font-bold py-3.5 rounded-xl text-base bg-green-700 text-white active:bg-green-800 transition-colors"
            >
              <span className="text-xl leading-none">+</span>
              {L('Add to cart', 'బుట్టకు చేర్చండి')}
            </button>
          )
        )}
        {onDelete && (
          <button
            onClick={onDelete}
            className="w-full border border-red-200 text-red-600 font-semibold py-2.5 rounded-xl text-sm active:bg-red-50"
          >
            {L('🗑 Delete', 'తొలగించు')}
          </button>
        )}
      </div>
    </div>
  )
}

function ComingSoonCard({ item, farmerId, onDelete }: { item: Produce; farmerId: string; onDelete?: () => void }) {
  const { tx, lang, L } = useLang()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleNotify = async () => {
    if (!name || !phone) return
    setLoading(true)
    await supabase.from('notify_requests').insert({
      farmer_id: farmerId,
      produce_name: item.name,
      requester_name: name,
      requester_phone: phone,
    })
    setSubmitted(true)
    setLoading(false)
  }

  return (
    <div className="bg-white rounded-xl border-2 border-dashed border-gray-200 p-4">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h3 className="font-bold text-gray-700 text-sm">{item.emoji ?? '🌱'} {localizeName(item.name, lang, item.translations)}</h3>
          {item.available_to && (
            <p className="text-xs text-gray-500 mt-0.5">
              {tx.expected} {new Date(item.available_to).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
            </p>
          )}
        </div>
        <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-1 rounded-full">
          {tx.comingSoon}
        </span>
      </div>

      {submitted ? (
        <p className="text-sm text-green-700 font-semibold text-center py-2">{tx.notifySuccess}</p>
      ) : (
        <div className="space-y-2 mt-3">
          <input type="text" placeholder={tx.yourName} value={name} onChange={(e) => setName(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
          <input type="tel" placeholder={tx.yourPhone} value={phone} onChange={(e) => setPhone(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
          <button onClick={handleNotify} disabled={loading}
            className="w-full bg-amber-600 text-white text-sm font-semibold py-2.5 rounded-lg disabled:opacity-60">
            {loading ? tx.saving : tx.notifyMe}
          </button>
        </div>
      )}

      {onDelete && (
        <button
          onClick={onDelete}
          className="mt-3 w-full border border-red-200 text-red-600 font-semibold py-2.5 rounded-lg text-sm active:bg-red-50"
        >
          {L('🗑 Delete', 'తొలగించు')}
        </button>
      )}
    </div>
  )
}
