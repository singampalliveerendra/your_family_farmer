'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter, usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { useLang } from '@/lib/LanguageContext'
import { localizeName } from '@/lib/localizeName'
import { compressImage } from '@/lib/imageCompress'
import { DEFAULT_DELIVERY_BASE_FEE, DEFAULT_DELIVERY_EXTRA_FEE } from '@/lib/delivery-fee'
import { computePlatformFee } from '@/lib/platform-fee'
import { formatPickupSlots, type PickupSchedule, type PickupPhones } from '@/lib/pickup-slots'

// ── RAZORPAY (disabled 2026-09-18) ── Checkout script, types and loader.
// Replaced by src/lib/cashfreeCheckout.ts.
// // Razorpay Checkout is loaded lazily — we only pull the script the first time
// // a buyer chooses to pay online, so the rest of the catalogue stays light on
// // slow connections.
// const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'
//
// type RazorpayResponse = {
//   razorpay_payment_id: string
//   razorpay_order_id: string
//   razorpay_signature: string
// }
// type RazorpayOptions = {
//   key: string
//   amount: number
//   currency: string
//   name: string
//   description?: string
//   order_id: string
//   handler: (res: RazorpayResponse) => void
//   prefill?: { name?: string; contact?: string }
//   theme?: { color?: string }
//   modal?: { ondismiss?: () => void }
// }
// type RazorpayInstance = {
//   open: () => void
//   // Subscribe to Checkout events, e.g. 'payment.failed'.
//   on: (event: string, handler: (response: unknown) => void) => void
// }
// declare global {
//   interface Window {
//     Razorpay?: new (options: RazorpayOptions) => RazorpayInstance
//   }
// }
//
// function loadRazorpayScript(): Promise<boolean> {
//   return new Promise((resolve) => {
//     if (typeof window === 'undefined') return resolve(false)
//     if (window.Razorpay) return resolve(true)
//     const script = document.createElement('script')
//     script.src = RAZORPAY_SCRIPT
//     script.onload = () => resolve(true)
//     script.onerror = () => resolve(false)
//     document.body.appendChild(script)
//   })
// }
import { loadCashfreeScript, runCashfreeCheckout } from '@/lib/cashfreeCheckout'
import { withoutBulkLines } from '@/lib/cartLine'
import { cartSumText, packLabel, packPerUnit, packsText, smallUnitOf, type CartPackFields } from '@/lib/packPricing'
import { cargoMinMessage, cargoNeeded, cargoShortBy, commonCargoServices, localMinMessage, localShortBy, parcelPaidBy, type CartCargoFields } from '@/lib/courierOptions'
import { useSavedBuyer } from '@/lib/savedBuyer'

export type CartItem = {
  listingId: string
  // The specific harvest this line is for. A produce (template) can have many
  // harvests (fresh vs pre-book), each its own sellable product with its own
  // stock — so the cart is keyed by harvestId, and two harvests of the same
  // listing are two separate lines. Legacy produce-card adds leave it unset and
  // fall back to keying by listingId.
  harvestId?: string
  // Harvest-specific display info, carried so the cart/checkout can show which
  // pick this is (e.g. "harvested 2 hours ago").
  harvestedAt?: string
  shelfLifeDays?: number
  qty: number
  // Smallest quantity this produce sells in (250 g mirchi, 1 kg rice). Carried
  // on the line so the cart can step it without re-reading the listing.
  // Absent on lines added before the feature existed — those read as 1.
  saleStep?: number
  name: string
  variety?: string
  emoji?: string
  pricePerKg?: number
  priceTier1Qty?: number
  priceTier1Price?: number
  priceTier2Qty?: number
  priceTier2Price?: number
  priceTier3Price?: number
  unit?: string
  stockQty?: number
  farmerId: string
  farmerName: string
  farmerPhone: string
  farmerVillage: string
  farmerSlug: string
  farmerPickupLocations?: string[]
  farmerPickupSlots?: PickupSchedule
  farmerPickupPhones?: PickupPhones
  farmerUpiId?: string
  farmerQrCodeUrl?: string
  // Pre-order: added after the buyer was told the latest harvest is finished
  // and agreed to wait (see PreorderConfirm). `preorderExpectedDate` is the
  // next-harvest date they were shown, in YYYY-MM-DD.
  //
  // A pre-order line carries NO stockQty — there is no stock to cap it against,
  // and a 0 there would have snapToStep quietly clamp the line to nothing.
  preorder?: boolean
  preorderExpectedDate?: string
  // Transportable produce from beyond the farmer's local radius (2026-11-05):
  // delivered by the farmer's courier for this charge (per farmer order, the
  // highest of its lines). The server recomputes it from the listing and the
  // delivery pincode's state.
  transportCharge?: number
  transportState?: 'AP' | 'TG'
} & CartPackFields // Sold in packs (2026-11-10): retailPackSize / Price / Tiers.
  & CartCargoFields // Cargo produce (2026-11-10): courierType / cargoServices / deliveryPaidBy.

export type CartState = Record<string, CartItem>

// The cart is keyed per harvest so two harvests of the same produce are two
// separate lines. Legacy produce-card items (no harvestId) key by listingId.
export const cartKeyOf = (item: { listingId: string; harvestId?: string }): string =>
  item.harvestId ?? item.listingId

export type ConsumerInfo = { name: string; phone: string }

// Loose email check for guest checkout — just enough to catch typos.
import { DEFAULT_STEP, normalizeStep, snapToStep, stepUp, stepDown, formatQty, roundQty } from '@/lib/saleStep'
import { formatHarvestDate } from '@/lib/harvestSchedule'
import { summarizeCart, grownLineKey } from '@/lib/cartSummary'
import { flightKeyframes, tapStillFresh } from '@/lib/cartFly'
import { navKindFor } from '@/lib/bottomNav'
import { isAddressComplete, formatAddress, type SavedAddress } from '@/lib/savedAddress'
import { normalizeDeliveryMode, canPickup, canDeliver, effectiveFulfillment, lineFulfillment, isException, type Fulfillment } from '@/lib/fulfillment'
import AddressFields from '@/components/consumer/AddressFields'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const CART_KEY = 'yff_cart_v1'
const CONSUMER_KEY = 'yff_consumer_v1'
const CART_EVENT = 'yff:cart-change'
const UPI_PENDING_KEY = 'yff_upi_pending_v1'
const UPI_LAUNCHED_KEY = 'yff_upi_launched_v1'

const readCart = (): CartState => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(CART_KEY)
    // Bulk lines saved while staging had a household "Buy wholesale" toggle
    // are dropped: bulk is for aggregators only (src/lib/cartLine.ts).
    return raw ? withoutBulkLines(JSON.parse(raw) as CartState) : {}
  } catch {
    return {}
  }
}

const writeCart = (next: CartState) => {
  localStorage.setItem(CART_KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(CART_EVENT))
}

function getActiveTier(qty: number, item: CartItem): { price?: number; isDiscount: boolean } {
  // A pack line: the price per unit that makes "per unit × qty" come out as
  // packs × the price of one pack — exactly what /api/orders/place charges.
  const pack = packPerUnit(qty, item)
  if (pack) return { price: pack.perUnit, isDiscount: pack.isDiscount }
  const { priceTier1Qty, priceTier1Price, priceTier2Qty, priceTier2Price, priceTier3Price } = item
  if (priceTier1Qty == null || priceTier1Price == null)
    return { price: item.pricePerKg, isDiscount: false }
  if (qty <= priceTier1Qty)
    return { price: priceTier1Price, isDiscount: false }
  if (priceTier2Qty != null && priceTier2Price != null) {
    if (qty <= priceTier2Qty) return { price: priceTier2Price, isDiscount: true }
    return { price: priceTier3Price ?? priceTier2Price, isDiscount: true }
  }
  if (priceTier3Price != null) return { price: priceTier3Price, isDiscount: true }
  return { price: priceTier1Price, isDiscount: false }
}

export function useCart() {
  const [cart, setCart] = useState<CartState>({})

  useEffect(() => {
    setCart(readCart())
    const sync = () => setCart(readCart())
    window.addEventListener(CART_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(CART_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const addItem = useCallback((item: Omit<CartItem, 'qty'>, qty?: number) => {
    const next = { ...readCart() }
    const key = cartKeyOf(item)
    const existing = next[key]
    // One step is the default add AND the minimum: "add to cart" on a 250 g
    // mirchi puts 250 g in, not a kilo.
    const step = normalizeStep(item.saleStep, item.unit)
    const added = qty ?? step
    const rawQty = roundQty(Math.max(step, (existing?.qty ?? 0) + added))
    const newQty = snapToStep(rawQty, step, item.stockQty ?? null)
    const merged = { ...item, qty: newQty }
    const { price } = getActiveTier(newQty, merged)
    next[key] = { ...merged, pricePerKg: price ?? item.pricePerKg }
    writeCart(next)
  }, [])

  const setQty = useCallback((listingId: string, qty: number) => {
    const next = { ...readCart() }
    // 0 still means "remove" — stepDown() returns 0 rather than parking the
    // line at a fraction of a step the farmer cannot weigh out.
    if (qty <= 0) delete next[listingId]
    else if (next[listingId]) {
      const existing = next[listingId]
      const step = normalizeStep(existing.saleStep, existing.unit)
      const cappedQty = snapToStep(qty, step, existing.stockQty ?? null)
      const updated = { ...existing, qty: cappedQty }
      const { price } = getActiveTier(cappedQty, updated)
      next[listingId] = { ...updated, pricePerKg: price ?? updated.pricePerKg }
    }
    writeCart(next)
  }, [])

  const removeItem = useCallback((listingId: string) => {
    const next = { ...readCart() }
    delete next[listingId]
    writeCart(next)
  }, [])

  const clear = useCallback(() => writeCart({}), [])

  const clearFarmer = useCallback((farmerId: string) => {
    const next = { ...readCart() }
    for (const key of Object.keys(next)) {
      if (next[key].farmerId === farmerId) delete next[key]
    }
    writeCart(next)
  }, [])

  const items = Object.values(cart)
  const count = items.reduce((sum, i) => sum + i.qty, 0)

  return { cart, items, count, addItem, setQty, removeItem, clear, clearFarmer }
}

export function useConsumerInfo() {
  const [info, setInfo] = useState<ConsumerInfo>({ name: '', phone: '' })

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const raw = localStorage.getItem(CONSUMER_KEY)
      if (raw) setInfo(JSON.parse(raw))
    } catch { /* ignore */ }
  }, [])

  const save = useCallback((next: ConsumerInfo) => {
    setInfo(next)
    localStorage.setItem(CONSUMER_KEY, JSON.stringify(next))
  }, [])

  return { info, save }
}

type UpiPaymentState = {
  farmerName: string
  farmerVillage: string
  farmerPhone: string
  upiId: string
  qrCodeUrl?: string
  amount: number
  orderIds: string[]
  // Guest checkout has no session cookie, so the post-payment routes are
  // authorised by this short-lived token from /api/orders/place — it is bound to
  // exactly these order ids. Absent (and unnecessary) for signed-in buyers.
  guestToken?: string
  farmerId: string
  buyerName: string
  buyerPhone: string
  items: Array<{ name: string; variety?: string; emoji?: string; qty: number; unit?: string; pricePerKg?: number }>
  pickupLocation?: string
  // Platform fee (moderator commission) and delivery charge, both included in
  // `amount` and shown as their own breakdown lines on the success screen so
  // the total stays transparent. They are two different charges to two
  // different parties — never fold the delivery charge into the platform fee.
  platformFee?: number
  deliveryFee?: number
  // Part-paid COD: `amount` is the deposit just paid online, and this is what
  // the buyer still owes the rider in cash at the door. Undefined on a
  // fully-prepaid order.
  codBalanceDue?: number
  // Razorpay payment id (online) or the buyer-entered UTR (manual UPI). Shown on
  // the success screen as the Transaction ID.
  transactionId?: string
}

/* ─── Cart bar ───────────────────────────────────────── */
// The cart lives on its own full-screen route (/consumer/cart). Buyers were
// adding items and then not knowing how to order, so instead of a small cart
// pill this is a full-width bottom bar (Blinkit / Swiggy style) that says what
// to do next: "3 items · ₹240 — View cart →". Each add bumps the badge once
// and briefly flips the subtitle to "Added"; the very first add ever also
// shows a one-time hint bubble. No looping animation — it would turn into
// noise, and it's off entirely under prefers-reduced-motion (globals.css).
// `raised` lifts the bar above a page's own fixed bottom action bar (the
// produce and harvest detail pages have one) so the two don't overlap.
const CART_HINT_SEEN_KEY = 'yff_cart_hint_seen_v1'

/**
 * The add-to-cart moment, shared by the two cart targets: this bar, and the
 * raised cart button in the bottom menu (components/BottomNav.tsx). Whichever
 * one is on screen passes `enabled`; the other stays idle so an add never flies
 * twice. On each add it tosses the item's emoji from the tapped button into
 * `iconRef`, then calls `onLand` when it arrives (badge bump, haptic tick).
 */
export function useCartAddFlight(
  iconRef: { current: HTMLElement | null },
  onLand: () => void,
  onAdd?: (firstEver: boolean) => void,
  enabled = true,
) {
  // Latest callbacks without re-subscribing the listeners on every render.
  const landRef = useRef(onLand)
  const addRef = useRef(onAdd)
  useEffect(() => { landRef.current = onLand; addRef.current = onAdd })
  // Where and when the buyer last tapped — the flight's take-off point.
  const lastTap = useRef<{ x: number; y: number; at: number } | null>(null)
  const lastCart = useRef<CartState | null>(null)

  useEffect(() => {
    if (!enabled) return
    const onDown = (e: PointerEvent) => { lastTap.current = { x: e.clientX, y: e.clientY, at: Date.now() } }
    document.addEventListener('pointerdown', onDown, { capture: true, passive: true })
    return () => document.removeEventListener('pointerdown', onDown, { capture: true })
  }, [enabled])

  // React only to CART_EVENT (a write in this tab), never to the initial
  // hydrate from localStorage — a cart restored on page load is not an "add".
  useEffect(() => {
    if (!enabled) return
    lastCart.current = readCart()
    const onChange = () => {
      const next = readCart()
      const grownKey = grownLineKey(lastCart.current ?? {}, next)
      lastCart.current = next
      if (!grownKey) return
      let seen = true
      try {
        seen = localStorage.getItem(CART_HINT_SEEN_KEY) === '1'
        if (!seen) localStorage.setItem(CART_HINT_SEEN_KEY, '1')
      } catch { /* storage blocked — skip the hint */ }
      addRef.current?.(!seen)
      const land = () => {
        landRef.current()
        try { navigator.vibrate?.(12) } catch { /* no haptics */ }
      }
      flyToCart(next[grownKey]?.emoji || '🛒', lastTap.current, iconRef, land)
    }
    window.addEventListener(CART_EVENT, onChange)
    return () => window.removeEventListener(CART_EVENT, onChange)
  }, [enabled, iconRef])
}

export function CartFab({ raised = false }: { raised?: boolean }) {
  const { cart, items } = useCart()
  const { L } = useLang()
  const router = useRouter()
  const { requireAuth } = useConsumerAuth()
  const pathname = usePathname()
  const { lines, subtotal } = summarizeCart(items)
  // Pages with the buyer menu bar have a cart button in it, so this bar steps
  // aside there (every buyer page now has the menu; this is the fallback).
  const navHasCart = navKindFor(pathname) === 'buyer'

  // `bump` is a counter used as the badge's React key, so each add remounts it
  // and replays the one-shot animation.
  const [bump, setBump] = useState(0)
  const [justAdded, setJustAdded] = useState(false)
  const [showHint, setShowHint] = useState(false)
  // `shine` is the landing glow's key, like `bump`: each landing replays it.
  const [shine, setShine] = useState(0)
  const iconRef = useRef<HTMLSpanElement | null>(null)
  const addedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => { clearTimeout(addedTimer.current); clearTimeout(hintTimer.current) }, [])

  // If a UPI payment was in progress (page refreshed mid-payment), send the
  // buyer straight to the cart page so they can finish / record it.
  useEffect(() => {
    const pending = localStorage.getItem(UPI_PENDING_KEY)
    const launched = localStorage.getItem(UPI_LAUNCHED_KEY)
    if (pending && launched) router.push('/consumer/cart')
  }, [router])

  // The badge bump + shine land when the flying item arrives, not before.
  useCartAddFlight(
    iconRef,
    () => { setBump((b) => b + 1); setShine((n) => n + 1) },
    (firstEver) => {
      setJustAdded(true)
      clearTimeout(addedTimer.current)
      addedTimer.current = setTimeout(() => setJustAdded(false), 2000)
      if (firstEver) {
        setShowHint(true)
        clearTimeout(hintTimer.current)
        hintTimer.current = setTimeout(() => setShowHint(false), 6000)
      }
    },
    !navHasCart,
  )

  if (navHasCart) return null
  if (Object.keys(cart).length === 0) return null

  // A page's own bottom action bar is ~64px tall; clear it (plus a gap) when raised.
  const bottomExpr = raised
    ? 'calc(max(12px, env(safe-area-inset-bottom, 12px)) + 76px)'
    : 'max(12px, env(safe-area-inset-bottom, 12px))'

  // Opening the cart asks for login (2026-12-18); adding never does.
  const go = () => requireAuth(() => router.push('/consumer/cart'))

  return (
    <>
      {/* In-flow spacer so the fixed bar never hides the end of the page. */}
      <div aria-hidden className="h-20" />
      <div className="fixed left-0 right-0 z-[60] px-3 pointer-events-none" style={{ bottom: bottomExpr }}>
        <div className="max-w-lg mx-auto relative pointer-events-auto">
          {showHint && (
            <button
              type="button"
              onClick={go}
              className="cart-hint-in absolute bottom-full right-2 mb-2.5 bg-gray-900 text-white text-xs font-semibold rounded-xl px-3 py-2 shadow-lg text-left max-w-[260px]"
            >
              {L('Added! Tap the green bar to review and place your order.',
                'చేర్చబడింది! ఆర్డర్ చేయడానికి క్రింది ఆకుపచ్చ బార్ నొక్కండి.')}
              <span aria-hidden className="absolute -bottom-1.5 right-8 w-3 h-3 bg-gray-900 rotate-45" />
            </button>
          )}
          <button
            key={`bar-${shine}`}
            type="button"
            onClick={go}
            className={`${shine > 0 ? 'cart-shine ' : ''}cart-bar-in relative overflow-hidden w-full bg-green-700 active:bg-green-800 text-white rounded-2xl shadow-2xl flex items-center gap-3 px-4 py-3`}
            aria-label={L(`View cart, ${lines} items, ₹${subtotal}`, `బుట్ట చూడండి, ${lines} వస్తువులు, ₹${subtotal}`)}
          >
            <span ref={iconRef} className="relative flex-shrink-0">
              <CartIcon />
              <span
                key={bump}
                className={`${bump > 0 ? 'cart-bump ' : ''}absolute -top-2 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-green-950 text-[11px] font-extrabold flex items-center justify-center`}
              >
                {lines}
              </span>
            </span>
            <span className="flex-1 min-w-0 text-left ml-1">
              <span className="block font-extrabold text-sm leading-tight">
                {lines} {L(lines === 1 ? 'item' : 'items', 'వస్తువులు')}
                {subtotal > 0 && <> · ₹{subtotal.toLocaleString('en-IN')}</>}
              </span>
              <span className="block text-[11px] text-green-100 leading-tight mt-0.5 truncate">
                {justAdded
                  ? L('✓ Added to cart', '✓ బుట్టలో చేర్చబడింది')
                  : L('Tap to place your order', 'ఆర్డర్ చేయడానికి నొక్కండి')}
              </span>
            </span>
            <span className="flex-shrink-0 flex items-center gap-1 font-extrabold text-sm">
              {L('View cart', 'బుట్ట చూడండి')}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </span>
          </button>
        </div>
      </div>
    </>
  )
}

// Toss the added item's emoji from the tapped button into the cart icon.
// Skipped (landing straight away) under reduced motion, when the add didn't
// follow a recent tap, or when the bar isn't on screen to aim at. The bar may
// be mounting in this very render (first add), so the target is read a frame
// later.
function flyToCart(
  emoji: string,
  tap: { x: number; y: number; at: number } | null,
  iconRef: { current: HTMLElement | null },
  land: () => void,
) {
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || !tap || !tapStillFresh(tap.at, Date.now())) { land(); return }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const icon = iconRef.current
    if (!icon || typeof document.body.animate !== 'function') { land(); return }
    const r = icon.getBoundingClientRect()
    const size = 44
    const bubble = document.createElement('div')
    bubble.setAttribute('aria-hidden', 'true')
    bubble.textContent = emoji
    Object.assign(bubble.style, {
      position: 'fixed', left: '0', top: '0', width: `${size}px`, height: `${size}px`,
      borderRadius: '9999px', background: '#fff', boxShadow: '0 6px 18px rgba(0,0,0,0.22)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px',
      zIndex: '70', pointerEvents: 'none', willChange: 'transform, opacity',
    })
    document.body.appendChild(bubble)
    const anim = bubble.animate(
      flightKeyframes({ x: tap.x, y: tap.y }, { x: r.left + r.width / 2, y: r.top + r.height / 2 }, size),
      { duration: 650, easing: 'cubic-bezier(0.45, 0, 0.55, 1)', fill: 'forwards' },
    )
    const done = () => { bubble.remove(); land() }
    anim.onfinish = done
    anim.oncancel = done
  }))
}

/* ─── Cart view (full-page route, or legacy bottom-sheet) ─ */
export function CartSheet({
  items,
  onClose,
  fullPage = false,
}: {
  items: CartItem[]
  onClose: () => void
  // When true, render as a full-screen page (the /consumer/cart route) with a
  // back arrow instead of a dimmed bottom-sheet overlay.
  fullPage?: boolean
}) {
  const { setQty, removeItem, clear, clearFarmer } = useCart()
  const { info, save: saveInfo } = useConsumerInfo()
  const { consumer, openAuth, requireAuth } = useConsumerAuth()
  const { lang, L } = useLang()
  // Guest checkout: when not logged in, the buyer also supplies an email and
  // (always) an address. `isGuest` flips the form into guest mode.
  const isGuest = !consumer
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi'>('upi')
  const [showMorePayment, setShowMorePayment] = useState(false)
  // ONE pickup/delivery choice for the whole order (src/lib/fulfillment.ts).
  // Lines whose produce the farmer doesn't allow that way fall back to the
  // other and are highlighted, instead of asking pickup/delivery per line.
  // Lines are still SENT per line, so one checkout can still mix the two.
  // Home delivery is the default — with a saved address it's zero typing.
  // The delivery charge is one figure for the whole checkout: a base charge plus
  // an extra charge for each farmer beyond the first (each is another rider
  // pickup stop). It's charged with the order (prepaid / in the COD deposit) so
  // it can be refunded if an order is declined or cancelled.
  const [orderChoice, setOrderChoice] = useState<Fulfillment>('home_delivery')
  // Per-produce fulfillment the farmer allowed ('pickup' | 'courier' | 'both'),
  // keyed by listingId and fetched fresh at checkout. Constrains which delivery
  // options the consumer may pick per item, so a "Pickup only" produce can't be
  // ordered for home delivery and vice-versa. Missing/legacy rows fall back to 'both'.
  const [deliveryModes, setDeliveryModes] = useState<Record<string, string>>({})
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [deliveryCity, setDeliveryCity] = useState('')
  const [deliveryLandmark, setDeliveryLandmark] = useState('')
  const [deliveryPincode, setDeliveryPincode] = useState('')
  const [deliveryAltPhone, setDeliveryAltPhone] = useState('')
  // The signed-in buyer's saved address (/consumer/profile). When there is one
  // the cart shows it as a pre-selected card instead of the form; "different
  // address" opens the empty form for this order only and never overwrites it.
  // With none saved, `saveAddressForNext` stores what they type once an order
  // with home delivery is placed. `savedAddrState` 'error' (e.g. migration not
  // run yet) hides the save option and leaves the plain form as before.
  const [savedAddr, setSavedAddr] = useState<SavedAddress | null>(null)
  const [savedAddrState, setSavedAddrState] = useState<'idle' | 'ready' | 'error'>('idle')
  const [addrChoice, setAddrChoice] = useState<'saved' | 'other'>('saved')
  const [saveAddressForNext, setSaveAddressForNext] = useState(true)
  const addressSavedThisCheckout = useRef(false)
  // Set once the buyer types in the address form, so a saved address arriving
  // late (slow 4G) never overwrites what they've already entered.
  const addressTyped = useRef(false)
  const [sentFarmers, setSentFarmers] = useState<Record<string, boolean>>({})
  const [pickupByFarmer, setPickupByFarmer] = useState<Record<string, string>>({})
  // Cargo produce (2026-11-10): the cargo service the buyer picks per farmer —
  // one parcel per farmer, from the services every cargo line lists.
  const [cargoByFarmer, setCargoByFarmer] = useState<Record<string, string>>({})
  // Optional "who to call at the pickup point", per farmer — the pickup twin of
  // deliveryAltPhone. Blank means the farmer just uses the account's buyer_phone.
  const [pickupPhoneByFarmer, setPickupPhoneByFarmer] = useState<Record<string, string>>({})
  const [toast, setToast] = useState('')
  const [placingUpiOrder, setPlacingUpiOrder] = useState<string | null>(null)
  const [submittingResult, setSubmittingResult] = useState(false)
  // One idempotency key per farmer checkout attempt. Kept until the order
  // actually saves, so a retry after a dropped response reuses the same key
  // and the server returns the existing order instead of placing a new one.
  const idempotencyKeys = useRef<Record<string, string>>({})
  const getIdempotencyKey = (farmerId: string): string => {
    if (!idempotencyKeys.current[farmerId]) {
      idempotencyKeys.current[farmerId] =
        (typeof crypto !== 'undefined' && crypto.randomUUID)
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`
    }
    return idempotencyKeys.current[farmerId]
  }
  // One checkout id shared by every farmer's batch in this checkout, so the
  // server can link them and refund the delivery charge across farmers. Created
  // lazily on the first order placed; reset when the cart empties (new checkout).
  const checkoutIdRef = useRef<string | null>(null)
  const getCheckoutId = (): string => {
    if (!checkoutIdRef.current) {
      checkoutIdRef.current =
        (typeof crypto !== 'undefined' && crypto.randomUUID)
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`
    }
    return checkoutIdRef.current
  }
  const [paidDone, setPaidDone] = useState(false)
  // Live UPI IDs and QR codes fetched from DB — always up to date, overrides stale cart data
  const [liveUpiIds, setLiveUpiIds] = useState<Record<string, string>>({})
  const [liveQrUrls, setLiveQrUrls] = useState<Record<string, string>>({})
  // Live COD acceptance per farmer (default false until fetched)
  const [liveCodEnabled, setLiveCodEnabled] = useState<Record<string, boolean>>({})
  // Percent of a COD order the buyer prepays online. 0 = old full-cash COD.
  const [codDepositPercent, setCodDepositPercent] = useState(0)
  const [showUpiAppFallback, setShowUpiAppFallback] = useState(false)
  const [utrNote, setUtrNote] = useState('')
  // Mandatory payment screenshot upload (UPI flow)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofPreview, setProofPreview] = useState('')
  const [proofUploading, setProofUploading] = useState(false)
  const [proofUploaded, setProofUploaded] = useState(false)
  const [proofError, setProofError] = useState('')
  const [cashMode, setCashMode] = useState(false)
  const [switchingToCash, setSwitchingToCash] = useState(false)
  const [upiScreen, setUpiScreen] = useState<UpiPaymentState | null>(null)
  // Razorpay online payment: which farmer group is mid-payment, and whether
  // the latest order was paid online (drives the success copy below).
  const [payingOnline, setPayingOnline] = useState<string | null>(null)
  // The checkout closed and we're asking Cashfree whether it was paid (can take
  // up to ~2 min while a UPI app payment is confirmed by the bank).
  const [confirmingPay, setConfirmingPay] = useState(false)
  const [onlinePaid, setOnlinePaid] = useState(false)

  // Global platform fee (moderator commission), added on top of each farmer
  // group's subtotal. 0 unless a moderator has set one.
  const [platformFeePercent, setPlatformFeePercent] = useState(0)
  useEffect(() => {
    supabase
      .from('platform_settings')
      .select('fee_percent')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        const p = Number(data?.fee_percent)
        if (Number.isFinite(p) && p > 0) setPlatformFeePercent(p)
      })
  }, [])

  // Moderator-set delivery charges. base is charged once per checkout; extra is
  // added for each farmer beyond the first. Read for display only — the server
  // is authoritative at placement. Falls back to the launch defaults.
  const [deliveryBase, setDeliveryBase] = useState(DEFAULT_DELIVERY_BASE_FEE)
  const [deliveryExtra, setDeliveryExtra] = useState(DEFAULT_DELIVERY_EXTRA_FEE)
  useEffect(() => {
    supabase
      .from('platform_settings')
      .select('delivery_base_fee, delivery_extra_fee')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        const b = Number(data?.delivery_base_fee)
        const e = Number(data?.delivery_extra_fee)
        if (Number.isFinite(b) && b >= 0) setDeliveryBase(b)
        if (Number.isFinite(e) && e >= 0) setDeliveryExtra(e)
      })
  }, [])

  // A fresh checkout (empty cart → new items) must get a new checkout id, so an
  // abandoned checkout's id is never reused by the next one.
  useEffect(() => {
    if (items.length === 0) checkoutIdRef.current = null
  }, [items.length])

  // Refs for use inside event listeners (avoids stale closures)
  const upiScreenRef = useRef<UpiPaymentState | null>(null)
  const autoTriggeredRef = useRef(false)

  useEffect(() => { upiScreenRef.current = upiScreen }, [upiScreen])

  // Wipe every trace of a previous payment attempt.
  //
  // The success screen renders on `upiScreen && paidDone`, and nothing used to
  // reset those two flags — they only ever went true. So a buyer who cancelled
  // on the Razorpay sheet could be dropped straight back onto a leftover
  // "Payment successful!" screen from an earlier attempt in the same session.
  // Every payment now starts by clearing this state and every abort path clears
  // it again, so the success screen is reachable only from a payment that
  // actually verified.
  const resetPaymentScreen = useCallback(() => {
    setUpiScreen(null)
    setPaidDone(false)
    setOnlinePaid(false)
    setCashMode(false)
    autoTriggeredRef.current = false
    localStorage.removeItem(UPI_PENDING_KEY)
    localStorage.removeItem(UPI_LAUNCHED_KEY)
  }, [])

  // Update payment status to claimed and clear cart. The farmer is alerted via
  // the realtime subscription on their dashboard — no WhatsApp message opened.
  const triggerPostPayment = useCallback(async (screen: UpiPaymentState, utrRef: string) => {
    setSubmittingResult(true)
    const updateData: Record<string, unknown> = { payment_status: 'pending_confirmation' }
    if (utrRef.trim()) {
      updateData.utr_number = utrRef.trim()
      // Surface the UTR as the Transaction ID on the success screen.
      setUpiScreen({ ...screen, transactionId: utrRef.trim() })
    }
    // Server-side: the route re-derives who may touch these rows from the
    // session cookie (or the guest token) and only ever sets
    // 'pending_confirmation' — the browser can no longer name a payment status.
    await fetch('/api/consumer/orders/payment-claimed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        orderIds: screen.orderIds,
        utr: utrRef.trim() || undefined,
        guestToken: screen.guestToken,
      }),
    }).catch(() => null)
    clearFarmer(screen.farmerId)
    localStorage.removeItem(UPI_PENDING_KEY)
    localStorage.removeItem(UPI_LAUNCHED_KEY)
    setSubmittingResult(false)
    setPaidDone(true)
  }, [clearFarmer])

  // Keep a ref to triggerPostPayment so visibilitychange handler is never stale
  const triggerPostPaymentRef = useRef(triggerPostPayment)
  useEffect(() => { triggerPostPaymentRef.current = triggerPostPayment }, [triggerPostPayment])

  // On mount: only restore payment screen when UPI app was actually launched.
  // If launched is missing the user just viewed (or closed) the payment screen — don't restore.
  useEffect(() => {
    const pending = localStorage.getItem(UPI_PENDING_KEY)
    const launched = localStorage.getItem(UPI_LAUNCHED_KEY)
    if (!pending || !launched) return
    try {
      const saved = JSON.parse(pending) as UpiPaymentState
      setUpiScreen(saved)
      if (!autoTriggeredRef.current) {
        autoTriggeredRef.current = true
        triggerPostPayment(saved, '')
      }
    } catch { /* ignore corrupt data */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // intentionally runs once on mount only

  // Persist upiScreen to localStorage whenever it changes — but only for a real
  // UPI payment. A COD success reuses upiScreen for its confirmation screen and
  // has nothing to resume, so we never persist it. A Razorpay-paid order is the
  // same: it is already settled, and persisting it left a "pending UPI payment"
  // entry that a later visit could restore as a phantom payment screen.
  useEffect(() => {
    if (upiScreen && !cashMode && !onlinePaid) {
      localStorage.setItem(UPI_PENDING_KEY, JSON.stringify(upiScreen))
    }
  }, [upiScreen, cashMode, onlinePaid])

  // When user returns from UPI app (no page reload): auto-trigger WhatsApp
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return
      if (!localStorage.getItem(UPI_LAUNCHED_KEY)) return
      if (autoTriggeredRef.current) return
      const screen = upiScreenRef.current
      if (!screen) return
      autoTriggeredRef.current = true
      triggerPostPaymentRef.current(screen, '')
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  // Cargo only for far buyers (2026-11-27): each farm's rough area, to tell a
  // buyer within 20 km (normal home delivery) from one further away (cargo).
  // No buyer location, or no farm point → cargo, to be safe (cargoNeeded).
  const savedBuyer = useSavedBuyer()
  const [farmAreaById, setFarmAreaById] = useState<Record<string, { lat: number; lng: number }>>({})
  const cargoFarmerKey = [...new Set(items.filter((i) => i.courierType === 'cargo').map((i) => i.farmerId).filter(Boolean))].sort().join(',')
  useEffect(() => {
    if (!cargoFarmerKey) return
    let cancelled = false
    fetch(`/api/farm-areas?ids=${encodeURIComponent(cargoFarmerKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!cancelled && j?.areas) setFarmAreaById(j.areas) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [cargoFarmerKey])

  // Fetch whether each farmer in the cart accepts cash, when the sheet opens.
  // (UPI ID / QR are no longer read: buyers pay online through Cashfree, and
  // since the security fix (2026-11-04) those columns are not public. Asking
  // for them here would fail the WHOLE read and lose the cash setting too.)
  useEffect(() => {
    const farmerIds = [...new Set(items.map((i) => i.farmerId).filter(Boolean))]
    if (farmerIds.length === 0) return
    supabase
      .from('farmers')
      .select('id, cod_enabled')
      .in('id', farmerIds)
      .then(({ data }) => {
        if (!data) return
        const codMap: Record<string, boolean> = {}
        for (const f of data) codMap[f.id] = f.cod_enabled === true
        setLiveCodEnabled(codMap)
      })
  }, [items])

  // Part-paid COD: how much of the bill the buyer prepays online. Read here only
  // to DISCLOSE the amount before they commit — the server recomputes it at
  // placement and is the authority. 0 (or an unmigrated column) means the old
  // full-cash COD, and nothing extra is shown.
  useEffect(() => {
    supabase
      .from('platform_settings')
      .select('cod_deposit_percent')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        const pct = Number(data?.cod_deposit_percent)
        setCodDepositPercent(Number.isFinite(pct) && pct > 0 ? pct : 0)
      })
  }, [])

  // Fetch each produce's allowed fulfillment mode (delivery_mode) so the
  // delivery choice below can be limited to what the farmer permits per produce.
  useEffect(() => {
    const listingIds = [...new Set(items.map((i) => i.listingId).filter(Boolean))]
    if (listingIds.length === 0) { setDeliveryModes({}); return }
    supabase
      .from('produce_listings')
      .select('id, delivery_mode')
      .in('id', listingIds)
      .then(({ data }) => {
        if (!data) return
        const map: Record<string, string> = {}
        for (const l of data) map[l.id] = (l.delivery_mode as string | null) ?? 'both'
        setDeliveryModes(map)
      })
  }, [items])

  useEffect(() => {
    setName(info.name)
    setPhone(info.phone)
  }, [info])

  // When the consumer logs in, prefer their authenticated profile over any
  // stale form data from the legacy localStorage entry.
  useEffect(() => {
    if (!consumer) return
    if (consumer.name) setName(consumer.name)
    if (consumer.phone) setPhone(consumer.phone)
  }, [consumer])

  // Group items by farmer
  const byFarmer = items.reduce<Record<string, CartItem[]>>((acc, item) => {
    (acc[item.farmerId] = acc[item.farmerId] ?? []).push(item)
    return acc
  }, {})
  const farmerGroups = Object.values(byFarmer)

  // Per-line fulfillment: the order-wide choice, unless this produce's
  // farmer-set delivery_mode doesn't allow it. If nothing in the cart can go
  // the chosen way, the choice itself flips (effectiveFulfillment).
  const modeOf = (it: CartItem) => normalizeDeliveryMode(deliveryModes[it.listingId])
  const effectiveChoice = effectiveFulfillment(orderChoice, items.map(modeOf))
  const deliveryOf = (it: CartItem): Fulfillment => lineFulfillment(effectiveChoice, modeOf(it))
  const isExceptionItem = (it: CartItem) => isException(effectiveChoice, modeOf(it))
  const exceptionCount = items.filter(isExceptionItem).length
  const anyCanDeliver = items.some((it) => canDeliver(modeOf(it)))
  const anyCanPickup = items.some((it) => canPickup(modeOf(it)))

  // Address form is needed as soon as any line is home delivery.
  const anyDelivery = items.some((it) => deliveryOf(it) === 'home_delivery')
  // A delivered transportable line goes by the farmer's courier, not our rider.
  // Cargo lines go by cargo, anywhere in India (2026-11-11) — but only for a
  // buyer more than 20 km from the farm, or whose distance we can't tell
  // (2026-11-27); nearer, it is the normal home delivery. Nothing for
  // transport is charged online.
  const goesByCargo = (it: CartItem) => it.courierType === 'cargo' && cargoNeeded(farmAreaById[it.farmerId], savedBuyer)
  const isTransported = (it: CartItem) => (it.transportCharge != null || goesByCargo(it)) && deliveryOf(it) === 'home_delivery'
  const anyRiderDelivery = items.some((it) => deliveryOf(it) === 'home_delivery' && !isTransported(it))
  const needsAddress = anyDelivery

  // The address actually being sent — the saved one copied in, or what the
  // buyer typed. Every order still gets its own copy of these fields.
  const typedAddress: SavedAddress = {
    address: deliveryAddress, city: deliveryCity, landmark: deliveryLandmark,
    pincode: deliveryPincode, altPhone: deliveryAltPhone,
  }
  const applyAddress = (a: SavedAddress) => {
    setDeliveryAddress(a.address)
    setDeliveryCity(a.city)
    setDeliveryLandmark(a.landmark)
    setDeliveryPincode(a.pincode)
    setDeliveryAltPhone(a.altPhone)
  }
  const usingSavedAddress = !!consumer && !!savedAddr && addrChoice === 'saved'

  // Load the signed-in buyer's saved address (again if they log in mid-checkout)
  // and copy it into the delivery fields unless they've already typed one.
  useEffect(() => {
    if (!consumer) return
    let cancelled = false
    void (async () => {
      const r = await fetch('/api/consumer/profile', { credentials: 'same-origin' }).catch(() => null)
      const json = r?.ok ? await r.json().catch(() => null) : null
      if (cancelled) return
      if (!json) { setSavedAddrState('error'); return }
      const a = (json.address ?? null) as SavedAddress | null
      setSavedAddr(a)
      setSavedAddrState('ready')
      // Already typing → keep their form open ("different address") rather
      // than showing a saved card that doesn't match what will be sent.
      if (a && addressTyped.current) setAddrChoice('other')
      else if (a) { setAddrChoice('saved'); applyAddress(a) }
    })()
    return () => { cancelled = true }
  }, [consumer?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const chooseSavedAddress = () => {
    if (!savedAddr) return
    setAddrChoice('saved')
    applyAddress(savedAddr)
  }
  const chooseOtherAddress = () => {
    setAddrChoice('other')
    applyAddress({ address: '', city: '', landmark: '', pincode: '', altPhone: '' })
  }

  // First order with home delivery and nothing saved yet: keep what they typed
  // for next time (if they left the box ticked). Once per checkout, and never
  // when they picked "different address" — that one is a one-off.
  const maybeSaveAddress = () => {
    if (!consumer || savedAddr || savedAddrState !== 'ready' || !saveAddressForNext) return
    if (addressSavedThisCheckout.current || !isAddressComplete(typedAddress)) return
    addressSavedThisCheckout.current = true
    const snapshot = { ...typedAddress }
    void fetch('/api/consumer/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(snapshot),
    }).catch(() => null)
  }

  const baseDetailsMissing = !name.trim() || phone.replace(/\D/g, '').length < 10
  const deliveryDetailsMissing = needsAddress && !isAddressComplete(typedAddress)
  // Pickup contact phone is optional, but a half-typed one is worse than none —
  // the farmer would dial a dead number. Blank is fine; anything else must be
  // a full 10 digits.
  const pickupPhoneInvalid = (farmerId: string) => {
    const digits = (pickupPhoneByFarmer[farmerId] ?? '').replace(/\D/g, '')
    return digits.length > 0 && digits.length < 10
  }
  const anyPickupPhoneInvalid = farmerGroups.some((g) => {
    const f = g[0]
    return g.some((it) => deliveryOf(it) === 'self_pickup') && pickupPhoneInvalid(f.farmerId)
  })
  // A cargo parcel needs one of the farmer's ToPay services picked.
  const cargoLinesOf = (g: CartItem[]) => g.filter((it) => isTransported(it) && it.courierType === 'cargo')
  const cargoMissing = (g: CartItem[]) => {
    const c = cargoLinesOf(g)
    return c.length > 0 && !commonCargoServices(c).includes(cargoByFarmer[g[0].farmerId] ?? '')
  }
  const anyCargoMissing = farmerGroups.some(cargoMissing)
  // The farmer's optional minimum for a cargo parcel (2026-12-04): below it
  // the buyer adds more or switches to pickup. The server checks it too.
  const cargoShortOf = (g: CartItem[]) =>
    cargoShortBy(cargoLinesOf(g).map((it) => ({ cargoMinOrder: it.cargoMinOrder, amount: (it.pricePerKg ?? 0) * it.qty })))
  const anyCargoShort = farmerGroups.some((g) => cargoShortOf(g).short > 0)
  // The farmer's optional minimum for LOCAL home delivery (2026-12-17): the
  // farmer's home-delivered lines that are not cargo. Pickup has no minimum.
  // The server checks it too.
  const localShortOf = (g: CartItem[]) =>
    localShortBy(g.filter((it) => deliveryOf(it) === 'home_delivery' && !isTransported(it))
      .map((it) => ({ localMinOrder: it.localMinOrder, amount: (it.pricePerKg ?? 0) * it.qty })))
  const anyLocalShort = farmerGroups.some((g) => localShortOf(g).short > 0)
  const detailsMissing = baseDetailsMissing || deliveryDetailsMissing || anyPickupPhoneInvalid || anyCargoMissing || anyCargoShort || anyLocalShort

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
  }

  // Server-authoritative order placement. Prices, buyer identity, and COD
  // permission are computed/checked on the server using the consumer's
  // session cookie — never trusted from the cart's client-side state.
  const placeOrderViaApi = async (
    group: CartItem[],
    paymentMethod: 'upi' | 'cod' | 'cashfree',
  ): Promise<
    | {
        ok: true; orderIds: string[]; total: number
        platformFee: number; deliveryFee: number
        codDeposit: number; codBalanceDue: number
        guestToken?: string
      }
    | { ok: false; error: string }
  > => {
    const f = group[0]
    // Whether this farmer's order has any home-delivery line — decides if we
    // send the address. Pickup location is always sent; the API stamps it on
    // pickup rows only.
    const groupHasDelivery = group.some((it) => deliveryOf(it) === 'home_delivery')
    // This farmer's position in the checkout — index 0 carries the base delivery
    // charge, the rest carry the additional charge. anyDelivery is the whole-cart
    // gate (does ANY line, at any farmer, ship by our rider).
    const farmerIndex = farmerGroups.findIndex((g) => g[0].farmerId === f.farmerId)
    const r = await fetch('/api/orders/place', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        farmerId: f.farmerId,
        paymentMethod,
        pickupLocation: pickupByFarmer[f.farmerId] || null,
        pickupPhone: pickupPhoneByFarmer[f.farmerId]?.replace(/\D/g, '').slice(-10) || null,
        pickupLocationPhone: f.farmerPickupPhones?.[pickupByFarmer[f.farmerId] ?? ''] || null,
        cargoService: cargoLinesOf(group).length ? (cargoByFarmer[f.farmerId] || null) : null,
        // The buyer's saved location, so the server can apply the same 20 km
        // cargo rule (it re-checks; nothing here is trusted for prices).
        buyerLat: savedBuyer?.lat ?? null,
        buyerLng: savedBuyer?.lng ?? null,
        items: group.map((it) => ({
          listingId: it.listingId,
          harvestId: it.harvestId,
          qty: it.qty,
          deliveryType: isTransported(it) ? 'courier' : deliveryOf(it),
          // Consent to wait for the next harvest. The server still tries to
          // claim stock for the line and only makes it a pre-order if there is
          // genuinely none, so this can never turn an in-stock buy into a wait.
          preorder: it.preorder === true ? true : undefined,
          preorderExpectedDate: it.preorder === true ? it.preorderExpectedDate : undefined,
        })),
        deliveryAddress: groupHasDelivery ? deliveryAddress.trim() : null,
        deliveryCity: groupHasDelivery ? deliveryCity.trim() : null,
        deliveryLandmark: groupHasDelivery ? deliveryLandmark.trim() : null,
        deliveryPincode: groupHasDelivery ? deliveryPincode.trim() : null,
        deliveryAltPhone: groupHasDelivery ? deliveryAltPhone.replace(/\D/g, '').slice(-10) : null,
        idempotencyKey: getIdempotencyKey(f.farmerId),
        checkoutId: getCheckoutId(),
        deliveryChargeApplies: anyRiderDelivery,
        deliveryFarmerIndex: farmerIndex < 0 ? 0 : farmerIndex,
      }),
    }).catch(() => null)
    if (!r) return { ok: false, error: L('Network error. Please try again.', 'నెట్‌వర్క్ లోపం. మళ్ళీ ప్రయత్నించండి.') }
    const json = await r.json().catch(() => ({}))
    if (!r.ok || !json?.ok) return { ok: false, error: json?.error ?? L('Could not place order.', 'ఆర్డర్ పెట్టలేకపోయాం.') }
    // Order saved — drop the key so a genuinely new order later gets a fresh one.
    delete idempotencyKeys.current[f.farmerId]
    if (groupHasDelivery) maybeSaveAddress()
    return {
      ok: true,
      orderIds: json.orderIds,
      total: json.total,
      platformFee: Number(json.platformFee) || 0,
      deliveryFee: Number(json.deliveryFee) || 0,
      codDeposit: Number(json.codDeposit) || 0,
      codBalanceDue: Number(json.codBalanceDue) || 0,
      guestToken: typeof json.guestToken === 'string' ? json.guestToken : undefined,
    }
  }

  // Collect the COD deposit online. The orders are already placed (status
  // pending, payment_status pending) — this charges the deposit and, on
  // success, /api/orders/razorpay/verify moves them to 'deposit_paid' with the
  // balance still owed in cash. If the buyer bails out of the payment sheet the
  // orders are abandoned exactly like a failed prepaid order, so we never leave
  // a confirmed order the buyer never paid a deposit on.
  const payCodDeposit = async (
    group: CartItem[],
    placed: { orderIds: string[]; total: number; codDeposit: number; codBalanceDue: number; guestToken?: string },
  ) => {
    const f = group[0]
    const buyerPhone = phone.replace(/\D/g, '').slice(-10)
    resetPaymentScreen()
    setPayingOnline(f.farmerId)

    const [scriptOk, createRes] = await Promise.all([
      loadCashfreeScript(),
      fetch('/api/orders/cashfree/create', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: placed.orderIds, guestToken: placed.guestToken }),
      })
        .then((r) => r.json().catch(() => null))
        .catch(() => null),
    ])

    const abandonOrders = async () => {
      await fetch('/api/orders/abandon', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: placed.orderIds, guestToken: placed.guestToken }),
      }).catch(() => {})
    }

    if (!scriptOk || !window.Cashfree) {
      setPayingOnline(null)
      showToast(L('Could not load the payment screen. Check your connection.', 'చెల్లింపు స్క్రీన్ లోడ్ కాలేదు. మీ కనెక్షన్ చూడండి.'))
      void abandonOrders()
      return
    }
    if (!createRes?.ok) {
      setPayingOnline(null)
      showToast(createRes?.error ?? L('Could not start the deposit payment. Please try again.', 'డిపాజిట్ చెల్లింపు ప్రారంభించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
      void abandonOrders()
      return
    }

    const summary: UpiPaymentState = {
      farmerName: f.farmerName,
      farmerVillage: f.farmerVillage,
      farmerPhone: f.farmerPhone,
      upiId: '',
      amount: placed.codDeposit,
      codBalanceDue: placed.codBalanceDue,
      orderIds: placed.orderIds,
      guestToken: placed.guestToken,
      farmerId: f.farmerId,
      buyerName: name.trim(),
      buyerPhone,
      items: group.map((it) => ({
        name: it.name,
        variety: it.variety,
        emoji: it.emoji,
        qty: it.qty,
        unit: it.unit,
        pricePerKg: it.pricePerKg,
      })),
    }

    // ── RAZORPAY (disabled 2026-09-18, replaced by Cashfree below) ──
    // let settled = false
    // const rzp = new window.Razorpay({
    //   key: createRes.keyId,
    //   amount: createRes.amount,
    //   currency: createRes.currency,
    //   name: f.farmerName,
    //   description: `Deposit — ₹${placed.codBalanceDue} due in cash on delivery`,
    //   order_id: createRes.razorpayOrderId,
    //   prefill: { name: name.trim(), contact: buyerPhone },
    //   theme: { color: '#15803d' },
    //   modal: {
    //     ondismiss: () => {
    //       if (settled) return
    //       setPayingOnline(null)
    //       resetPaymentScreen()
    //       showToast(L('Deposit not paid. Your order was not placed.', 'డిపాజిట్ చెల్లించలేదు. మీ ఆర్డర్ నమోదు కాలేదు.'))
    //       void abandonOrders()
    //     },
    //   },
    //   handler: async (res) => {
    //     settled = true
    //     const vr = await fetch('/api/orders/razorpay/verify', {
    //       method: 'POST',
    //       credentials: 'same-origin',
    //       headers: { 'Content-Type': 'application/json' },
    //       body: JSON.stringify({
    //         razorpayOrderId: res.razorpay_order_id,
    //         razorpayPaymentId: res.razorpay_payment_id,
    //         razorpaySignature: res.razorpay_signature,
    //       }),
    //     })
    //       .then((r) => r.json().catch(() => null))
    //       .catch(() => null)
//
    //     setPayingOnline(null)
    //     if (!vr?.ok) {
    //       showToast(vr?.error ?? L('Deposit could not be verified. Please contact support.', 'డిపాజిట్ ధృవీకరించలేకపోయాం. సపోర్ట్‌ను సంప్రదించండి.'))
    //       return
    //     }
    //     clearFarmer(f.farmerId)
    //     setSentFarmers((s) => ({ ...s, [f.farmerId]: true }))
    //     setOnlinePaid(true)
    //     setUpiScreen({ ...summary, transactionId: res.razorpay_payment_id })
    //     setPaidDone(true)
    //   },
    // })
    // rzp.on('payment.failed', () => {
    //   if (settled) return
    //   setPayingOnline(null)
    //   resetPaymentScreen()
    //   showToast(L('Deposit payment failed. Your order was not placed — please try again.', 'డిపాజిట్ చెల్లింపు విఫలమైంది. మీ ఆర్డర్ నమోదు కాలేదు — మళ్ళీ ప్రయత్నించండి.'))
    //   void abandonOrders()
    // })
    // rzp.open()
    // Cashfree: open the checkout, then let the server decide what happened.
    const outcome = await runCashfreeCheckout(createRes, { guestToken: placed.guestToken }, () => setConfirmingPay(true))
    setPayingOnline(null)
    setConfirmingPay(false)
    if (outcome.kind === 'paid') {
      clearFarmer(f.farmerId)
      setSentFarmers((s) => ({ ...s, [f.farmerId]: true }))
      setOnlinePaid(true)
      setUpiScreen({ ...summary, transactionId: outcome.paymentId })
      setPaidDone(true)
      return
    }
    resetPaymentScreen()
    if (outcome.kind === 'unpaid') {
      showToast(L('Deposit not paid. Your order was not placed.', 'డిపాజిట్ చెల్లించలేదు. మీ ఆర్డర్ నమోదు కాలేదు.'))
      void abandonOrders()
      return
    }
    if (outcome.kind === 'processing') {
      // A UPI payment is still being confirmed. Don't cancel anything — the
      // webhook marks the order paid when the bank confirms.
      showToast(L(
        'Your payment is still being confirmed by the bank. Please check My Orders in a few minutes — do not pay again.',
        'మీ చెల్లింపును బ్యాంక్ ఇంకా ధృవీకరిస్తోంది. కొన్ని నిమిషాల్లో నా ఆర్డర్లు చూడండి — మళ్ళీ చెల్లించవద్దు.',
      ))
      return
    }
    showToast(outcome.error ?? L('Deposit could not be verified. Please contact support.', 'డిపాజిట్ ధృవీకరించలేకపోయాం. సపోర్ట్‌ను సంప్రదించండి.'))
  }

  // COD flow: save order via server endpoint. Farmer is alerted via realtime
  // subscription on their dashboard — no WhatsApp opened on the consumer side.
  const handleCodOrderFarmer = async (group: CartItem[]) => {
    if (detailsMissing) return
    saveInfo({ name: name.trim(), phone: phone.trim() })
    const f = group[0]
    const buyerPhone = phone.replace(/\D/g, '').slice(-10)
    const result = await placeOrderViaApi(group, 'cod')
    if (!result.ok) {
      showToast(result.error)
      return
    }

    // Part-paid COD: the buyer prepays a deposit online and pays the rest in
    // cash at the door. Collect that deposit now, through the same Razorpay
    // flow as a fully-prepaid order — /api/orders/razorpay/create charges only
    // cod_deposit because these rows are payment_method 'cod'.
    //
    // If the deposit is switched off (0%), fall through to the old cash-only
    // confirmation below and nothing is charged.
    if (result.codDeposit > 0) {
      await payCodDeposit(group, result)
      return
    }

    setSentFarmers((s) => ({ ...s, [f.farmerId]: true }))
    // Show the "Order placed!" success screen (cash variant) — same screen the
    // UPI / online flows use. Without this the cart just empties and the buyer
    // never gets a confirmation. cashMode keeps the persist effect from leaving
    // a stale UPI-pending entry (there's no payment to resume for COD).
    setCashMode(true)
    setUpiScreen({
      farmerName: f.farmerName,
      farmerVillage: f.farmerVillage,
      farmerPhone: f.farmerPhone,
      upiId: '',
      qrCodeUrl: undefined,
      amount: result.total,
      orderIds: result.orderIds,
      guestToken: result.guestToken,
      farmerId: f.farmerId,
      buyerName: name.trim(),
      buyerPhone,
      items: group.map((it) => ({
        name: it.name,
        variety: it.variety,
        emoji: it.emoji,
        qty: it.qty,
        unit: it.unit,
        pricePerKg: it.pricePerKg,
      })),
      pickupLocation: group.some((it) => deliveryOf(it) === 'self_pickup') ? (pickupByFarmer[f.farmerId] || undefined) : undefined,
    })
    setPaidDone(true)
    clearFarmer(f.farmerId)
  }

  // UPI flow: save orders via server endpoint, then show the payment screen.
  const handleUpiOrderFarmer = async (group: CartItem[]) => {
    if (detailsMissing) return
    const f = group[0]
    const upiId = liveUpiIds[f.farmerId] ?? f.farmerUpiId ?? ''
    const qrCodeUrl = liveQrUrls[f.farmerId] ?? f.farmerQrCodeUrl
    if (!upiId && !qrCodeUrl) return

    setUtrNote('')
    setShowUpiAppFallback(false)
    setCashMode(false)
    // Fresh UPI session — clear any previous screenshot state
    if (proofPreview) URL.revokeObjectURL(proofPreview)
    setProofFile(null)
    setProofPreview('')
    setProofUploaded(false)
    setProofUploading(false)
    setProofError('')
    saveInfo({ name: name.trim(), phone: phone.trim() })
    setPlacingUpiOrder(f.farmerId)

    const buyerPhone = phone.replace(/\D/g, '').slice(-10)
    const result = await placeOrderViaApi(group, 'upi')
    setPlacingUpiOrder(null)

    if (!result.ok) {
      showToast(result.error)
      return
    }

    autoTriggeredRef.current = false
    setUpiScreen({
      farmerName: f.farmerName,
      farmerVillage: f.farmerVillage,
      farmerPhone: f.farmerPhone,
      upiId,
      qrCodeUrl,
      amount: result.total,
      orderIds: result.orderIds,
      guestToken: result.guestToken,
      farmerId: f.farmerId,
      buyerName: name.trim(),
      buyerPhone: buyerPhone,
      items: group.map((it) => ({
        name: it.name,
        variety: it.variety,
        emoji: it.emoji,
        qty: it.qty,
        unit: it.unit,
        pricePerKg: it.pricePerKg,
      })),
      pickupLocation: group.some((it) => deliveryOf(it) === 'self_pickup') ? (pickupByFarmer[f.farmerId] || undefined) : undefined,
    })
  }

  // Online flow (Razorpay): place orders → create a Razorpay order → open
  // Checkout → verify the signature server-side → show success. Money is
  // collected into the platform's Razorpay account, not the farmer's UPI.
  const handleRazorpayOrderFarmer = async (group: CartItem[]) => {
    if (detailsMissing) return
    const f = group[0]
    saveInfo({ name: name.trim(), phone: phone.trim() })
    resetPaymentScreen()
    setPayingOnline(f.farmerId)

    const buyerPhone = phone.replace(/\D/g, '').slice(-10)

    // 1. Place the orders (status pending) on the server.
    const result = await placeOrderViaApi(group, 'cashfree')
    if (!result.ok) {
      setPayingOnline(null)
      showToast(result.error)
      return
    }

    // 2. Load Checkout and create the matching Razorpay order in parallel.
    const [scriptOk, createRes] = await Promise.all([
      loadCashfreeScript(),
      fetch('/api/orders/cashfree/create', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: result.orderIds, guestToken: result.guestToken }),
      })
        .then((r) => r.json().catch(() => null))
        .catch(() => null),
    ])

    if (!scriptOk || !window.Cashfree) {
      setPayingOnline(null)
      showToast(L('Could not load the payment screen. Check your connection.', 'చెల్లింపు స్క్రీన్ లోడ్ కాలేదు. మీ కనెక్షన్ చూడండి.'))
      return
    }
    if (!createRes?.ok) {
      setPayingOnline(null)
      showToast(createRes?.error ?? L('Could not start payment. Please try again.', 'చెల్లింపు ప్రారంభించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
      return
    }

    // Order summary kept for the success screen once payment verifies. The
    // online charge (createRes.amount, in paise) is the authoritative total the
    // buyer pays — subtotal plus platform fee plus delivery — so show that, not
    // the fee-less subtotal. The two fees come from the create route itself;
    // deriving them by subtracting the subtotal would collapse both into one.
    const chargedTotal = Math.round((createRes.amount ?? result.total * 100) / 100)
    const summary: UpiPaymentState = {
      farmerName: f.farmerName,
      farmerVillage: f.farmerVillage,
      farmerPhone: f.farmerPhone,
      upiId: '',
      amount: chargedTotal,
      platformFee: Math.max(0, Number(createRes.platformFee) || result.platformFee || 0),
      deliveryFee: Math.max(0, Number(createRes.deliveryFee) || result.deliveryFee || 0),
      orderIds: result.orderIds,
      guestToken: result.guestToken,
      farmerId: f.farmerId,
      buyerName: name.trim(),
      buyerPhone,
      items: group.map((it) => ({
        name: it.name,
        variety: it.variety,
        emoji: it.emoji,
        qty: it.qty,
        unit: it.unit,
        pricePerKg: it.pricePerKg,
      })),
    }

    // ── RAZORPAY (disabled 2026-09-18, replaced by Cashfree below) ──
    // // Once the payment succeeds we mark it settled so a trailing dismiss/failed
    // // event can never abandon an order the buyer actually paid for.
    // let settled = false
    // Undo a placed-but-unpaid order: the buyer failed or cancelled payment, so
    // the order must not be initiated. Cancels the pending rows and frees the
    // reserved stock server-side.
    const abandonOrders = async () => {
      await fetch('/api/orders/abandon', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: result.orderIds, guestToken: result.guestToken }),
      }).catch(() => {})
    }

    // ── RAZORPAY (disabled 2026-09-18, replaced by Cashfree below) ──
    // // 3. Open Razorpay Checkout.
    // const rzp = new window.Razorpay({
    //   key: createRes.keyId,
    //   amount: createRes.amount,
    //   currency: createRes.currency,
    //   name: f.farmerName,
    //   description: 'YourFamilyFarmer order',
    //   order_id: createRes.razorpayOrderId,
    //   prefill: { name: name.trim(), contact: buyerPhone },
    //   theme: { color: '#15803d' },
    //   modal: {
    //     ondismiss: () => {
    //       // Buyer closed Checkout without paying. Don't keep an unpaid order —
    //       // cancel it and release the stock so nothing is initiated.
    //       if (settled) return
    //       setPayingOnline(null)
    //       resetPaymentScreen()
    //       showToast(L('Payment cancelled. Your order was not placed.', 'చెల్లింపు రద్దైంది. మీ ఆర్డర్ నమోదు కాలేదు.'))
    //       void abandonOrders()
    //     },
    //   },
    //   handler: async (res) => {
    //     settled = true
    //     // 4. Verify the signature server-side before trusting the payment.
    //     const vr = await fetch('/api/orders/razorpay/verify', {
    //       method: 'POST',
    //       credentials: 'same-origin',
    //       headers: { 'Content-Type': 'application/json' },
    //       body: JSON.stringify({
    //         razorpayOrderId: res.razorpay_order_id,
    //         razorpayPaymentId: res.razorpay_payment_id,
    //         razorpaySignature: res.razorpay_signature,
    //       }),
    //     })
    //       .then((r) => r.json().catch(() => null))
    //       .catch(() => null)
//
    //     setPayingOnline(null)
    //     if (!vr?.ok) {
    //       showToast(vr?.error ?? L('Payment could not be verified. Please contact support.', 'చెల్లింపు ధృవీకరించలేకపోయాం. సపోర్ట్‌ను సంప్రదించండి.'))
    //       return
    //     }
    //     clearFarmer(f.farmerId)
    //     setOnlinePaid(true)
    //     setUpiScreen({ ...summary, transactionId: res.razorpay_payment_id })
    //     setPaidDone(true)
    //   },
    // })
    // // A declined card / failed UPI fires this. The payment didn't go through, so
    // // the order must not be initiated — cancel it and release the stock.
    // rzp.on('payment.failed', () => {
    //   if (settled) return
    //   setPayingOnline(null)
    //   resetPaymentScreen()
    //   showToast(L('Payment failed. Your order was not placed — please try again.', 'చెల్లింపు విఫలమైంది. మీ ఆర్డర్ నమోదు కాలేదు — మళ్ళీ ప్రయత్నించండి.'))
    //   void abandonOrders()
    // })
    // rzp.open()
    // 3. Open the Cashfree checkout; 4. the server confirms with Cashfree.
    const outcome = await runCashfreeCheckout(createRes, { guestToken: result.guestToken }, () => setConfirmingPay(true))
    setPayingOnline(null)
    setConfirmingPay(false)
    if (outcome.kind === 'paid') {
      clearFarmer(f.farmerId)
      setOnlinePaid(true)
      setUpiScreen({ ...summary, transactionId: outcome.paymentId })
      setPaidDone(true)
      return
    }
    resetPaymentScreen()
    if (outcome.kind === 'unpaid') {
      // Closed or failed without paying. Don't keep an unpaid order — cancel it
      // and release the stock so nothing is initiated.
      showToast(L('Payment not completed. Your order was not placed.', 'చెల్లింపు పూర్తి కాలేదు. మీ ఆర్డర్ నమోదు కాలేదు.'))
      void abandonOrders()
      return
    }
    if (outcome.kind === 'processing') {
      // A UPI payment is still being confirmed. Don't cancel anything — the
      // webhook marks the order paid when the bank confirms.
      showToast(L(
        'Your payment is still being confirmed by the bank. Please check My Orders in a few minutes — do not pay again.',
        'మీ చెల్లింపును బ్యాంక్ ఇంకా ధృవీకరిస్తోంది. కొన్ని నిమిషాల్లో నా ఆర్డర్లు చూడండి — మళ్ళీ చెల్లించవద్దు.',
      ))
      return
    }
    showToast(outcome.error ?? L('Payment could not be verified. Please contact support.', 'చెల్లింపు ధృవీకరించలేకపోయాం. సపోర్ట్‌ను సంప్రదించండి.'))
  }

  // Combined online flow (Razorpay) across EVERY farmer in the cart: place all
  // orders, then collect ONE payment for the combined total into the platform's
  // Razorpay account (the platform later settles each farmer). This is how a
  // multi-farmer cart pays once — pickup is still chosen per farmer above, and
  // the single delivery address is entered once at the end.
  const handleRazorpayOrderAll = async () => {
    if (detailsMissing) return
    // Every farmer that needs a named pickup point must have one chosen.
    const pickupMissing = farmerGroups.some((g) => {
      const f = g[0]
      const groupHasPickup = g.some((it) => deliveryOf(it) === 'self_pickup')
      return groupHasPickup && (f.farmerPickupLocations?.length ?? 0) > 0 && !pickupByFarmer[f.farmerId]
    })
    if (pickupMissing) { showToast(L('Please choose a pickup point for each farmer.', 'ప్రతి రైతుకు పికప్ స్థలం ఎంచుకోండి.')); return }

    saveInfo({ name: name.trim(), phone: phone.trim() })
    resetPaymentScreen()
    setPayingOnline('all')
    const buyerPhone = phone.replace(/\D/g, '').slice(-10)

    // Cancel a set of placed-but-unpaid orders and release their stock.
    const abandon = (ids: string[]) =>
      fetch('/api/orders/abandon', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: ids, guestBatches }),
      }).catch(() => {})

    // 1. Place every farmer's orders (status pending), gathering all ids and the
    //    running subtotal. If any group fails, undo the ones already placed.
    const allOrderIds: string[] = []
    // Guest checkout mints one token per placement, each bound to that farmer's
    // ids only — no single token can cover the combined batch, so we carry them
    // all and let the server require their union to match.
    const guestBatches: Array<{ orderIds: string[]; token: string }> = []
    let subtotal = 0
    for (const group of farmerGroups) {
      const result = await placeOrderViaApi(group, 'cashfree')
      if (!result.ok) {
        if (allOrderIds.length) await abandon(allOrderIds)
        setPayingOnline(null)
        showToast(result.error)
        return
      }
      allOrderIds.push(...result.orderIds)
      if (result.guestToken) guestBatches.push({ orderIds: result.orderIds, token: result.guestToken })
      subtotal += result.total
    }

    // 2. Load Checkout and create ONE Razorpay order spanning every id.
    const [scriptOk, createRes] = await Promise.all([
      loadCashfreeScript(),
      fetch('/api/orders/cashfree/create', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderIds: allOrderIds, guestBatches }),
      })
        .then((r) => r.json().catch(() => null))
        .catch(() => null),
    ])

    if (!scriptOk || !window.Cashfree) {
      await abandon(allOrderIds)
      setPayingOnline(null)
      showToast(L('Could not load the payment screen. Check your connection.', 'చెల్లింపు స్క్రీన్ లోడ్ కాలేదు. మీ కనెక్షన్ చూడండి.'))
      return
    }
    if (!createRes?.ok) {
      await abandon(allOrderIds)
      setPayingOnline(null)
      showToast(createRes?.error ?? L('Could not start payment. Please try again.', 'చెల్లింపు ప్రారంభించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
      return
    }

    const chargedTotal = Math.round((createRes.amount ?? subtotal * 100) / 100)
    const multi = farmerGroups.length > 1
    const summary: UpiPaymentState = {
      farmerName: multi ? `${farmerGroups.length} ${L('farmers', 'రైతులు')}` : farmerGroups[0][0].farmerName,
      farmerVillage: multi ? '' : farmerGroups[0][0].farmerVillage,
      farmerPhone: '',
      upiId: '',
      amount: chargedTotal,
      platformFee: Math.max(0, Number(createRes.platformFee) || 0),
      deliveryFee: Math.max(0, Number(createRes.deliveryFee) || 0),
      orderIds: allOrderIds,
      farmerId: 'all',
      buyerName: name.trim(),
      buyerPhone,
      items: items.map((it) => ({
        name: it.name, variety: it.variety, emoji: it.emoji,
        qty: it.qty, unit: it.unit, pricePerKg: it.pricePerKg,
      })),
    }

    // ── RAZORPAY (disabled 2026-09-18, replaced by Cashfree below) ──
    // let settled = false
    // const rzp = new window.Razorpay({
    //   key: createRes.keyId,
    //   amount: createRes.amount,
    //   currency: createRes.currency,
    //   name: 'YourFamilyFarmer',
    //   description: multi ? `Order from ${farmerGroups.length} farmers` : 'YourFamilyFarmer order',
    //   order_id: createRes.razorpayOrderId,
    //   prefill: { name: name.trim(), contact: buyerPhone },
    //   theme: { color: '#15803d' },
    //   modal: {
    //     ondismiss: () => {
    //       if (settled) return
    //       setPayingOnline(null)
    //       resetPaymentScreen()
    //       showToast(L('Payment cancelled. Your order was not placed.', 'చెల్లింపు రద్దైంది. మీ ఆర్డర్ నమోదు కాలేదు.'))
    //       void abandon(allOrderIds)
    //     },
    //   },
    //   handler: async (res) => {
    //     settled = true
    //     const vr = await fetch('/api/orders/razorpay/verify', {
    //       method: 'POST',
    //       credentials: 'same-origin',
    //       headers: { 'Content-Type': 'application/json' },
    //       body: JSON.stringify({
    //         razorpayOrderId: res.razorpay_order_id,
    //         razorpayPaymentId: res.razorpay_payment_id,
    //         razorpaySignature: res.razorpay_signature,
    //       }),
    //     })
    //       .then((r) => r.json().catch(() => null))
    //       .catch(() => null)
//
    //     setPayingOnline(null)
    //     if (!vr?.ok) {
    //       showToast(vr?.error ?? L('Payment could not be verified. Please contact support.', 'చెల్లింపు ధృవీకరించలేకపోయాం. సపోర్ట్‌ను సంప్రదించండి.'))
    //       return
    //     }
    //     clear() // whole cart paid in one go
    //     setOnlinePaid(true)
    //     setUpiScreen({ ...summary, transactionId: res.razorpay_payment_id })
    //     setPaidDone(true)
    //   },
    // })
    // rzp.on('payment.failed', () => {
    //   if (settled) return
    //   setPayingOnline(null)
    //   resetPaymentScreen()
    //   showToast(L('Payment failed. Your order was not placed — please try again.', 'చెల్లింపు విఫలమైంది. మీ ఆర్డర్ నమోదు కాలేదు — మళ్ళీ ప్రయత్నించండి.'))
    //   void abandon(allOrderIds)
    // })
    // rzp.open()
    const outcome = await runCashfreeCheckout(createRes, { guestBatches }, () => setConfirmingPay(true))
    setPayingOnline(null)
    setConfirmingPay(false)
    if (outcome.kind === 'paid') {
      clear() // whole cart paid in one go
      setOnlinePaid(true)
      setUpiScreen({ ...summary, transactionId: outcome.paymentId })
      setPaidDone(true)
      return
    }
    resetPaymentScreen()
    if (outcome.kind === 'unpaid') {
      showToast(L('Payment not completed. Your order was not placed.', 'చెల్లింపు పూర్తి కాలేదు. మీ ఆర్డర్ నమోదు కాలేదు.'))
      void abandon(allOrderIds)
      return
    }
    if (outcome.kind === 'processing') {
      // A UPI payment is still being confirmed. Don't cancel anything — the
      // webhook marks the order paid when the bank confirms.
      showToast(L(
        'Your payment is still being confirmed by the bank. Please check My Orders in a few minutes — do not pay again.',
        'మీ చెల్లింపును బ్యాంక్ ఇంకా ధృవీకరిస్తోంది. కొన్ని నిమిషాల్లో నా ఆర్డర్లు చూడండి — మళ్ళీ చెల్లించవద్దు.',
      ))
      return
    }
    showToast(outcome.error ?? L('Payment could not be verified. Please contact support.', 'చెల్లింపు ధృవీకరించలేకపోయాం. సపోర్ట్‌ను సంప్రదించండి.'))
  }

  const handlePickProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file after error
    if (!raw) return
    if (!raw.type.startsWith('image/')) {
      setProofError(L('Please pick an image (JPG/PNG/WEBP).', 'దయచేసి చిత్రం ఎంచుకోండి.'))
      return
    }
    if (raw.size > 12 * 1024 * 1024) {
      setProofError(L('Screenshot too large (max 12MB before compression).', 'స్క్రీన్‌షాట్ చాలా పెద్దది (కుదించే ముందు గరిష్ఠం 12MB).'))
      return
    }
    setProofError('')
    if (proofPreview) URL.revokeObjectURL(proofPreview)
    setProofUploaded(false)
    const compressed = await compressImage(raw, 1400, 0.75)
    setProofFile(compressed)
    setProofPreview(URL.createObjectURL(compressed))

    // Auto-upload immediately so the user knows it's saved before they tap "I Have Paid"
    if (!upiScreen) return
    setProofUploading(true)
    const fd = new FormData()
    fd.append('orderIds', upiScreen.orderIds.join(','))
    fd.append('file', compressed)
    const r = await fetch('/api/orders/upload-proof', {
      method: 'POST',
      body: fd,
      credentials: 'same-origin',
    }).catch(() => null)
    setProofUploading(false)
    if (!r) {
      setProofError(L('Upload failed — check your connection and try again.', 'అప్‌లోడ్ విఫలమైంది — మీ కనెక్షన్ చూసి మళ్ళీ ప్రయత్నించండి.'))
      return
    }
    const json = await r.json().catch(() => ({}))
    if (!r.ok || !json?.ok) {
      setProofError(json?.error ?? L('Upload failed.', 'అప్‌లోడ్ విఫలమైంది.'))
      return
    }
    setProofUploaded(true)
  }

  const handlePaymentSuccess = async () => {
    if (!upiScreen) return
    if (!proofUploaded) {
      setProofError(L('Please attach your payment screenshot first.', 'ముందుగా మీ చెల్లింపు స్క్రీన్‌షాట్ జతచేయండి.'))
      return
    }
    await triggerPostPayment(upiScreen, utrNote)
  }

  const handleCashOnPickup = async () => {
    if (!upiScreen) return
    setSwitchingToCash(true)
    await fetch('/api/consumer/orders/switch-to-cod', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ orderIds: upiScreen.orderIds, guestToken: upiScreen.guestToken }),
    }).catch(() => null)
    clearFarmer(upiScreen.farmerId)
    localStorage.removeItem(UPI_PENDING_KEY)
    localStorage.removeItem(UPI_LAUNCHED_KEY)
    setSwitchingToCash(false)
    setCashMode(true)
    setPaidDone(true)
  }

  const handleOpenUpiApp = () => {
    localStorage.setItem(UPI_LAUNCHED_KEY, '1')
    setShowUpiAppFallback(false)
    // target="_blank" keeps the current page alive when the OS hands off to the UPI app
    const a = document.createElement('a')
    a.href = 'upi://pay'
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => setShowUpiAppFallback(true), 2500)
  }

  const handleDownloadQR = async () => {
    if (!upiScreen?.qrCodeUrl) return
    try {
      const response = await fetch(upiScreen.qrCodeUrl)
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${upiScreen.farmerName.replace(/\s+/g, '_')}_UPI_QR.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      showToast(L('QR saved!', 'గ్యాలరీకి సేవ్ అయింది'))
    } catch {
      showToast(L('Could not save — please screenshot the QR', 'సేవ్ కాలేదు — QR స్క్రీన్‌షాట్ తీసుకోండి'))
    }
  }

  // Shell chrome — full-page route (/consumer/cart) vs the legacy dimmed
  // bottom-sheet overlay. The route version reads like a proper checkout page.
  const shellOuter = fullPage
    ? 'min-h-screen bg-gray-50'
    : 'fixed inset-0 z-[200] bg-black/50 flex items-end justify-center'
  const shellInner = fullPage
    ? 'bg-white w-full max-w-md mx-auto min-h-screen flex flex-col'
    : 'bg-white w-full max-w-md rounded-t-3xl max-h-[92vh] flex flex-col'
  const shellInnerCentered = fullPage
    ? 'bg-white w-full max-w-md mx-auto min-h-screen px-6 py-10 flex flex-col items-center justify-center text-center gap-4'
    : 'bg-white w-full max-w-md rounded-t-3xl px-6 py-10 flex flex-col items-center text-center gap-4'
  const headerRound = fullPage ? '' : 'rounded-t-3xl'

  // Success screen — shown after I Have Paid or Cash on Pickup
  if (upiScreen && paidDone) {
    return (
      <div className={shellOuter}>
        <div className={shellInnerCentered}>
          <div className="relative w-16 h-16">
            <span className={`order-success-ring ${cashMode ? 'bg-amber-300' : 'bg-green-300'}`} aria-hidden />
            <div className={`order-success-icon relative w-16 h-16 rounded-full flex items-center justify-center text-3xl font-black ${cashMode ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
              {cashMode ? '💵' : '✓'}
            </div>
          </div>
          <div className="order-success-rise">
            <h2 className="font-extrabold text-gray-900 text-xl">
              {cashMode ? L('Order placed!', 'ఆర్డర్ పెట్టారు!') : onlinePaid ? L('Payment successful!', 'చెల్లింపు విజయవంతం!') : L('Payment recorded!', 'చెల్లింపు నమోదైంది!')}
            </h2>
            <p className={`font-semibold mt-0.5 ${cashMode ? 'text-amber-700' : 'text-green-700'}`}>
              {cashMode
                ? L('Cash on Pickup', 'నగదు పికప్')
                : onlinePaid
                  ? L('Paid online', 'ఆన్‌లైన్ చెల్లింపు')
                  : L('Payment recorded!', 'చెల్లింపు నమోదైంది!')}
            </p>
          </div>
          <div className="bg-gray-50 rounded-2xl px-5 py-4 w-full text-left space-y-1">
            <p className="text-xs text-gray-500 font-medium">{cashMode ? L('Amount to pay', 'చెల్లించవలసిన మొత్తం') : L('Amount paid', 'చెల్లించిన మొత్తం')}</p>
            <p className="text-lg font-black text-green-900">₹{upiScreen.amount}</p>
            {((upiScreen.platformFee ?? 0) > 0 || (upiScreen.deliveryFee ?? 0) > 0) && (
              <div className="text-[11px] text-gray-500 space-y-0.5">
                <p>{L('Includes', 'వీటితో సహా')}:</p>
                {(upiScreen.platformFee ?? 0) > 0 && (
                  <p className="flex justify-between">
                    <span>{L('Platform fee', 'ప్లాట్‌ఫామ్ ఫీజు')}</span>
                    <span className="font-semibold text-gray-700">₹{upiScreen.platformFee}</span>
                  </p>
                )}
                {(upiScreen.deliveryFee ?? 0) > 0 && (
                  <p className="flex justify-between">
                    <span>{L('Delivery charge', 'డెలివరీ ఛార్జీ')}</span>
                    <span className="font-semibold text-gray-700">₹{upiScreen.deliveryFee}</span>
                  </p>
                )}
              </div>
            )}
            {!cashMode && upiScreen.transactionId && (
              <div className="pt-2">
                <p className="text-xs text-gray-500 font-medium">{L('Transaction ID', 'లావాదేవీ ID')}</p>
                <p className="font-mono text-sm font-bold text-gray-900 break-all">{upiScreen.transactionId}</p>
              </div>
            )}
          </div>
          {cashMode ? (
            <p className="text-sm text-gray-600 leading-snug">
              Pay ₹{upiScreen.amount} in cash when you collect your order from the farmer.
            </p>
          ) : onlinePaid ? (
            <>
              <p className="text-sm text-gray-600 leading-snug">
                {L('Payment confirmed', 'చెల్లింపు నిర్ధారించబడింది')}
              </p>
              <p className="text-xs text-gray-400 leading-snug">
                {L('The farmer has been notified and will prepare your order.', 'రైతుకు తెలియజేశాం, వారు మీ ఆర్డర్ సిద్ధం చేస్తారు.')}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-600 leading-snug">
                {L('Waiting for farmer confirmation', 'రైతు నిర్ధారణ కోసం వేచి ఉంది')}
              </p>
              <p className="text-xs text-gray-400 leading-snug">
                {L('The farmer will check their UPI app and confirm your payment.', 'రైతు తమ UPI యాప్ చూసి మీ చెల్లింపును ధృవీకరిస్తారు.')}
              </p>
            </>
          )}
          <Link
            href="/consumer/orders"
            className="w-full text-center text-sm font-semibold text-green-700 underline"
          >
            {L('Check order status', 'ఆర్డర్ స్థితి చూడండి')}
          </Link>
          <button
            onClick={() => { resetPaymentScreen(); onClose() }}
            className="w-full bg-green-700 text-white font-bold py-4 rounded-xl text-base active:bg-green-800"
          >
            {L('Done', 'మూసివేయి')}
          </button>
        </div>
      </div>
    )
  }

  // Payment screen shown after placing an order
  if (upiScreen) {
    return (
      <div className={shellOuter}>
        <div className={shellInner}>
          <div className={`sticky top-0 z-10 bg-white flex items-center gap-2 px-4 py-3 border-b border-gray-100 ${headerRound}`}>
            {fullPage && (
              <button onClick={onClose} className="text-gray-600 text-2xl leading-none p-1 -ml-1" aria-label={L('Back', 'వెనక్కు')}>←</button>
            )}
            <div className="flex-1 min-w-0">
              <h2 className="font-extrabold text-gray-900 text-lg">{L('Pay Farmer', 'రైతుకు చెల్లించండి')}</h2>
              <p className="text-xs text-gray-500">{L('Pay directly — no middleman', 'నేరుగా చెల్లించండి — మధ్యవర్తి లేరు')}</p>
            </div>
            {!fullPage && (
              <button onClick={onClose} className="text-gray-400 text-3xl leading-none p-1">×</button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
            {/* Amount + farmer */}
            <div className="bg-green-50 rounded-2xl p-4 text-center">
              <p className="text-sm font-bold text-green-700">🧑‍🌾 {upiScreen.farmerName}</p>
              <p className="text-xs text-green-600 mt-0.5">{upiScreen.farmerVillage}</p>
              <p className="text-4xl font-black text-green-900 mt-3">₹{upiScreen.amount}</p>
              <p className="text-sm text-green-700 mt-1">{L('Total amount to pay', 'చెల్లించవలసిన మొత్తం')}</p>
            </div>

            {/* QR code (if available) */}
            {upiScreen.qrCodeUrl && (
              <div className="bg-white border-2 border-gray-200 rounded-2xl p-4 flex flex-col items-center gap-2">
                <p className="text-xs font-bold text-gray-600 uppercase tracking-wide">{L('Scan QR Code to Pay', 'చెల్లించడానికి QR స్కాన్ చేయండి')}</p>
                <Image src={upiScreen.qrCodeUrl} alt={L('UPI QR Code', 'UPI QR కోడ్')} width={192} height={192} className="w-48 h-48 object-contain rounded-xl" />
                <p className="text-[11px] text-gray-500 text-center">{L('Open any UPI app → Scan QR', 'QR స్కాన్ చేయండి')}</p>
                <button
                  onClick={handleDownloadQR}
                  className="w-full border border-gray-300 text-gray-700 font-bold py-2.5 rounded-xl text-sm active:bg-gray-50 flex items-center justify-center gap-1.5 mt-1"
                >
                  <span>⬇️</span> {L('Save QR to Gallery', 'గ్యాలరీకి సేవ్ చేయండి')}
                </button>
              </div>
            )}

            {/* UPI pay instructions */}
            {upiScreen.upiId && (
              <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-4 space-y-3">
                <p className="text-xs font-extrabold text-blue-800 uppercase tracking-wide">
                  {L('How to pay', 'చెల్లింపు విధానం')}
                </p>

                {/* Steps */}
                <ol className="space-y-2.5">
                  <li className="flex gap-3 items-start">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center mt-0.5">1</span>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{L('Copy the UPI ID below', 'క్రింద ఉన్న UPI ID కాపీ చేయండి')}</p>
                    </div>
                  </li>
                  <li className="flex gap-3 items-start">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center mt-0.5">2</span>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{L('Open your UPI app (PhonePe / GPay / Paytm)', 'మీ UPI యాప్ తెరవండి')}</p>
                    </div>
                  </li>
                  <li className="flex gap-3 items-start">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center mt-0.5">3</span>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{L('Tap "Pay" → "Enter UPI ID" → paste the ID', '"Pay" నొక్కి → "UPI ID" నమోదు చేసి → పేస్ట్ చేయండి')}</p>
                    </div>
                  </li>
                  <li className="flex gap-3 items-start">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center mt-0.5">4</span>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{L(`Enter ₹${upiScreen.amount} and complete payment`, `₹${upiScreen.amount} నమోదు చేసి చెల్లింపు పూర్తి చేయండి`)}</p>
                    </div>
                  </li>
                </ol>

                {/* UPI ID copy row */}
                <div className="bg-white border border-blue-200 rounded-xl px-4 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] font-bold text-gray-500 mb-0.5 uppercase tracking-wide">{L('UPI ID', 'UPI ఐడీ')}</p>
                    <p className="font-mono text-sm font-bold text-gray-900 break-all">{upiScreen.upiId}</p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(upiScreen.upiId).catch(() => {})
                      showToast(L('UPI ID copied!', 'కాపీ అయింది'))
                    }}
                    className="flex-shrink-0 bg-blue-600 text-white font-bold px-4 py-2.5 rounded-xl text-xs active:bg-blue-700"
                  >
                    {L('Copy', 'కాపీ')}
                  </button>
                </div>

                {/* Open UPI App button */}
                <button
                  onClick={handleOpenUpiApp}
                  className="w-full bg-blue-600 text-white font-bold py-4 rounded-xl text-base active:bg-blue-700 flex items-center justify-center gap-2"
                >
                  {L('📲 Open UPI App', 'UPI యాప్ తెరవండి')}
                </button>

                {showUpiAppFallback && (
                  <p className="text-xs text-blue-700 text-center">
                    {L('App didn\'t open? Copy the UPI ID and pay manually in PhonePe, GPay, or Paytm.', 'యాప్ తెరుచుకోలేదా? UPI ID కాపీ చేసి మాన్యువల్‌గా చెల్లించండి.')}
                  </p>
                )}
              </div>
            )}

            {/* Optional transaction note */}
            <div>
              <label className="text-xs font-bold text-gray-600 uppercase tracking-wide block mb-1.5">
                {L('Transaction note (optional)', 'లావాదేవీ నోట్')}
              </label>
              <input
                type="text"
                inputMode="text"
                placeholder={L('e.g. GPay ref 123456', 'ఉదా. GPay రెఫ్ 123456')}
                value={utrNote}
                onChange={(e) => setUtrNote(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none"
              />
            </div>

            {/* Mandatory payment screenshot */}
            <div className={`rounded-2xl p-4 border-2 ${proofUploaded ? 'border-green-300 bg-green-50' : 'border-amber-300 bg-amber-50'}`}>
              <p className="text-xs font-extrabold uppercase tracking-wide mb-1.5 text-amber-800">
                {L('Payment screenshot (required)', 'చెల్లింపు స్క్రీన్‌షాట్ తప్పనిసరి')}
              </p>
              <p className="text-[11px] text-gray-600 mb-3 leading-snug">
                {L('Attach the success screen from your UPI app so the farmer can verify.', 'మీ UPI యాప్ నుండి సక్సెస్ స్క్రీన్‌షాట్ జతచేయండి.')}
              </p>

              {proofPreview ? (
                <div className="space-y-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={proofPreview}
                    alt={L('Payment screenshot', 'చెల్లింపు స్క్రీన్‌షాట్')}
                    className="w-full max-h-64 object-contain rounded-xl border border-gray-200 bg-white"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-bold ${proofUploaded ? 'text-green-700' : 'text-amber-700'}`}>
                      {proofUploading
                        ? L('Uploading...', 'అప్‌లోడ్ అవుతోంది...')
                        : proofUploaded
                          ? L('✓ Saved', 'సేవ్ అయింది')
                          : L('Not uploaded yet', 'ఇంకా అప్‌లోడ్ కాలేదు')}
                    </span>
                    <label className="text-xs font-bold text-blue-700 underline cursor-pointer">
                      {L('Change', 'మార్చండి')}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={handlePickProof}
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <label className="w-full bg-white border-2 border-dashed border-amber-400 text-amber-800 font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer active:bg-amber-100">
                  {L('📎 Attach screenshot', 'స్క్రీన్‌షాట్ జతచేయండి')}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handlePickProof}
                  />
                </label>
              )}

              {proofError && (
                <p className="text-xs text-red-700 mt-2 font-semibold">{proofError}</p>
              )}
            </div>

            {/* I Have Paid */}
            <button
              onClick={handlePaymentSuccess}
              disabled={submittingResult || proofUploading || !proofUploaded}
              className="w-full bg-green-700 text-white font-bold py-4 rounded-xl text-base disabled:opacity-50 active:bg-green-800"
            >
              {submittingResult
                ? L('Saving...', 'సేవ్ అవుతోంది...')
                : proofUploading
                  ? L('Uploading screenshot...', 'స్క్రీన్‌షాట్ అప్‌లోడ్ అవుతోంది...')
                  : !proofUploaded
                    ? L('Attach screenshot first', 'మొదట స్క్రీన్‌షాట్ జతచేయండి')
                    : L('✓ I Have Paid', 'చెల్లించాను')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={shellOuter}>
      {/* Toast */}
      {toast && (
        <div className="fixed top-5 left-0 right-0 flex justify-center z-[210] pointer-events-none px-4">
          <div className="bg-gray-900 text-white text-sm font-semibold px-5 py-2.5 rounded-full shadow-xl">
            {toast}
          </div>
        </div>
      )}
      <div className={shellInner}>
        {/* Header */}
        <div className={`sticky top-0 z-10 bg-white flex items-center gap-2 px-4 py-3 border-b border-gray-100 ${headerRound}`}>
          {fullPage && (
            <button onClick={onClose} className="text-gray-600 text-2xl leading-none p-1 -ml-1" aria-label={L('Back', 'వెనక్కు')}>←</button>
          )}
          <div className="flex-1 min-w-0">
            <h2 className="font-extrabold text-gray-900 text-lg">{L('Your cart', 'మీ బుట్ట')}</h2>
            <p className="text-xs text-gray-500">
              {L('Choose pickup or delivery per item', 'ప్రతి వస్తువుకు పికప్ లేదా డెలివరీ')}
            </p>
          </div>
          {!fullPage && (
            <button onClick={onClose} className="text-gray-400 text-3xl leading-none p-1">×</button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {items.length === 0 ? (
            <div className="text-center py-14 text-gray-400">
              <div className="text-5xl mb-3">🛒</div>
              <p className="font-semibold">{L('Your cart is empty', 'బుట్ట ఖాళీగా ఉంది')}</p>
              <Link href="/consumer" className="mt-4 inline-block text-green-700 text-sm font-bold underline">
                {L('Browse harvests →', 'కోతలు చూడండి →')}
              </Link>
            </div>
          ) : (
            <>
              {/* Consumer details */}
              <div className="bg-gray-50 rounded-2xl p-4 space-y-3">
                <div>
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wide block mb-1">
                    {L('Your name', 'మీ పేరు')}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={L('Ramya', 'రమ్య')}
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-700 uppercase tracking-wide block mb-1">
                    {L('Your WhatsApp number', 'వాట్సాప్ నంబర్')}
                  </label>
                  <div className="flex gap-2">
                    <span className="flex items-center px-3 bg-white border border-gray-200 rounded-xl text-sm text-gray-600 font-medium">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="9876543210"
                      maxLength={10}
                      className="flex-1 border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none bg-white"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-gray-500 leading-snug">
                  {L('Order status will be sent.', 'ఆర్డర్ స్థితి పంపబడుతుంది.')}
                </p>
              </div>

              {/* One pickup/delivery choice for the whole order. Only the lines
                  that can't follow it are flagged below. */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  {L('How do you want to receive your order?', 'మీ ఆర్డర్ ఎలా అందుకోవాలి?')}
                </p>
                <div className="flex gap-2">
                  {([
                    ['home_delivery', L('🛵 Home delivery', '🛵 హోమ్ డెలివరీ'), anyCanDeliver],
                    ['self_pickup', L('🚶 Pickup from farm', '🚶 పొలం నుండి పికప్'), anyCanPickup],
                  ] as const).map(([value, label, ok]) => (
                    <button
                      key={value}
                      type="button"
                      disabled={!ok}
                      onClick={() => setOrderChoice(value)}
                      className={`flex-1 px-3 py-3 rounded-xl border-2 text-sm font-bold ${
                        !ok
                          ? 'border-gray-100 bg-gray-50 text-gray-300 cursor-not-allowed'
                          : effectiveChoice === value
                            ? value === 'home_delivery' ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-green-600 bg-green-50 text-green-800'
                            : 'border-gray-200 bg-white text-gray-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!anyCanDeliver && (
                  <p className="text-[11px] text-gray-500">
                    {L('The farmers only offer pickup for these items.', 'ఈ వస్తువులకు రైతులు పికప్ మాత్రమే ఇస్తారు.')}
                  </p>
                )}
                {exceptionCount > 0 && (
                  <p className="text-[12px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    ⚠ {effectiveChoice === 'home_delivery'
                      ? L(`${exceptionCount} ${exceptionCount === 1 ? 'item is' : 'items are'} pickup only — the farmer doesn't deliver ${exceptionCount === 1 ? 'it' : 'them'}. Highlighted below.`,
                          `${exceptionCount} వస్తువు(లు) పికప్ మాత్రమే — రైతు డెలివరీ చేయరు. క్రింద హైలైట్ చేయబడ్డాయి.`)
                      : L(`${exceptionCount} ${exceptionCount === 1 ? 'item is' : 'items are'} delivery only — ${exceptionCount === 1 ? 'it' : 'they'} will come to your address. Highlighted below.`,
                          `${exceptionCount} వస్తువు(లు) డెలివరీ మాత్రమే — మీ చిరునామాకు వస్తాయి. క్రింద హైలైట్ చేయబడ్డాయి.`)}
                  </p>
                )}
              </div>

              {/* Farmer groups */}
              {farmerGroups.map((group, gi) => {
                const f = group[0]
                const total = group.reduce(
                  (s, it) => s + (it.pricePerKg ?? 0) * it.qty,
                  0,
                )
                const groupHasDelivery = group.some((it) => deliveryOf(it) === 'home_delivery')
                const groupHasPickup = group.some((it) => deliveryOf(it) === 'self_pickup')
                return (
                  <div
                    key={f.farmerId}
                    className="border border-gray-200 rounded-2xl overflow-hidden"
                  >
                    <div className="bg-green-50 px-4 py-3 border-b border-green-100 flex items-center justify-between">
                      <div className="min-w-0">
                        <p className="font-extrabold text-green-900 truncate">
                          🧑‍🌾 {f.farmerName}
                        </p>
                        <p className="text-xs text-green-700">📍 {f.farmerVillage}</p>
                      </div>
                      <span className={`text-[10px] font-bold text-white px-2 py-1 rounded-full whitespace-nowrap ${groupHasDelivery ? 'bg-blue-600' : 'bg-green-700'}`}>
                        {groupHasDelivery && groupHasPickup ? L('🛵 Pickup + Delivery', '🛵 పికప్ + డెలివరీ') : groupHasDelivery ? L('🛵 Delivery', '🛵 డెలివరీ') : L('Pickup', 'పికప్')}
                      </span>
                    </div>

                    <div className="p-3 space-y-2">
                      {/* Lines that can't follow the order choice go last and
                          are highlighted, so the exception stands apart. */}
                      {[...group].sort((a, b) => Number(isExceptionItem(a)) - Number(isExceptionItem(b))).map((it) => {
                        const key = cartKeyOf(it)
                        const exception = isExceptionItem(it)
                        return (
                        <div key={key} className={exception ? 'space-y-1.5 bg-amber-50 border border-amber-200 rounded-xl p-2 -mx-1' : 'space-y-1.5'}>
                          <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl bg-gray-50 flex items-center justify-center text-xl flex-shrink-0">
                            {it.emoji ?? '🌿'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-sm text-gray-900 truncate">
                              {localizeName(it.name, lang)}
                            </p>
                            {/* The buyer agreed to wait for this one. Repeated
                                here because the agreement happened pages ago,
                                and this is the screen where they part with the
                                money — nobody should reach payment without the
                                wait still in front of them. */}
                            {it.preorder && (
                              <p className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-bold text-amber-800 bg-amber-100 rounded-full px-1.5 py-0.5">
                                <span aria-hidden>🌾</span>
                                {(() => {
                                  const when = formatHarvestDate(it.preorderExpectedDate)
                                  return when
                                    ? L(`Pre-order · next harvest ~${when}`, `ముందస్తు ఆర్డర్ · తదుపరి కోత ~${when}`)
                                    : L('Pre-order · next harvest', 'ముందస్తు ఆర్డర్ · తదుపరి కోత')
                                })()}
                              </p>
                            )}
                            {it.pricePerKg && (
                              <>
                                <p className="text-xs text-gray-500">
                                  {(() => {
                                    const pack = packPerUnit(it.qty, it)
                                    return pack && it.retailPackSize
                                      ? `₹${pack.perPack} / ${packLabel(it.retailPackSize, it.unit)} ${L('pack', 'ప్యాక్')} × ${pack.packs}`
                                      : cartSumText(it.qty, it.pricePerKg, it.saleStep, it.unit, lang)
                                  })()}
                                </p>
                                <span className="inline-block mt-1 text-sm font-extrabold text-green-800 bg-green-100 px-2 py-0.5 rounded-md">
                                  {/* Rounded to the rupee, matching how the
                                      subtotal below is computed — a 0.25 line
                                      would otherwise show a paise tail. */}
                                  ₹{Math.round(it.pricePerKg * it.qty)}
                                </span>
                                {(() => {
                                  const itemFee = computePlatformFee(it.pricePerKg * it.qty, platformFeePercent)
                                  if (itemFee <= 0) return null
                                  return (
                                    <p className="text-[10px] text-gray-400 mt-0.5">
                                      + ₹{itemFee} {L('platform fee', 'ప్లాట్‌ఫామ్ ఫీజు')}
                                    </p>
                                  )
                                })()}
                              </>
                            )}
                            {getActiveTier(it.qty, it).isDiscount && (
                              <p className="text-[10px] font-semibold text-green-700 mt-0.5">
                                {it.retailPackSize ? L('Buy-more price applied', 'ఎక్కువ కొనుగోలు ధర వర్తింపు') : L('Bulk price applied', 'బల్క్ ధర వర్తింపు')}
                              </p>
                            )}
                            {it.retailPackSize ? (
                              <p className="text-[10px] text-gray-500 mt-0.5">{packsText(it.qty, it.retailPackSize, it.unit, L)}</p>
                            ) : null}
                          </div>
                          <QtyStepper
                            qty={it.qty}
                            maxQty={it.stockQty}
                            unit={it.unit || 'kg'}
                            step={normalizeStep(it.saleStep, it.unit)}
                            onSet={(n) => setQty(cartKeyOf(it), n)}
                            onDec={() => setQty(cartKeyOf(it), stepDown(it.qty, normalizeStep(it.saleStep, it.unit)))}
                            onInc={() => {
                              if (it.stockQty != null && it.qty >= it.stockQty) {
                                showToast(L('No more stock available', 'స్టాక్ అయిపోయింది'))
                                return
                              }
                              setQty(cartKeyOf(it), stepUp(it.qty, normalizeStep(it.saleStep, it.unit), it.stockQty ?? null))
                            }}
                          />
                          <button
                            onClick={() => removeItem(key)}
                            className="text-gray-300 text-xl px-1"
                            aria-label={L('Remove', 'తీసివేయి')}
                          >
                            ×
                          </button>
                          </div>
                          {/* Can't follow the order choice — say which way it goes. */}
                          {exception && (
                            <p className="pl-14 text-[11px] font-bold text-amber-800">
                              {deliveryOf(it) === 'self_pickup'
                                ? L(`🚶 Pickup only — collect from ${f.farmerName}`, `🚶 పికప్ మాత్రమే — ${f.farmerName} వద్ద తీసుకోండి`)
                                : L('🛵 Delivery only — comes to your address', '🛵 డెలివరీ మాత్రమే — మీ చిరునామాకు వస్తుంది')}
                            </p>
                          )}
                        </div>
                        )
                      })}

                      {/* Below the farmer's home-delivery minimum (2026-12-17). */}
                      {(() => {
                        const { min, short } = localShortOf(group)
                        if (short <= 0) return null
                        const m = localMinMessage(f.farmerName, min, short)
                        return (
                          <p role="alert" className="mt-2 text-[12px] font-semibold text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 leading-snug">
                            {L(m.en, m.te)}
                          </p>
                        )
                      })()}

                      {total > 0 && (() => {
                        // This farmer's share of the one checkout delivery charge:
                        // base for the first farmer, extra for each additional one.
                        // Charged whenever ANY line in the checkout is home delivery.
                        const dFee = anyRiderDelivery ? (gi === 0 ? deliveryBase : deliveryExtra) : 0
                        // Transportable lines: one courier charge for this farmer (the highest).
                        const tFee = group.filter(isTransported).reduce((m, it) => Math.max(m, it.transportCharge ?? 0), 0)
                        const transported = group.some(isTransported)
                        const isExtraFarmer = gi > 0
                        // Sum the per-item fees so the line matches the per-item
                        // breakdown shown above (and what the server charges).
                        const pFee = group.reduce((s, it) => s + computePlatformFee((it.pricePerKg ?? 0) * it.qty, platformFeePercent), 0)
                        // No extra fees → keep the simple "estimated total" line.
                        if (dFee <= 0 && pFee <= 0 && !transported) {
                          return (
                            <div className="flex items-center justify-between pt-2 border-t border-gray-100 mt-2">
                              <span className="text-xs text-gray-500">{L('Estimated total', 'మొత్తం')}</span>
                              <span className="font-extrabold text-gray-900">₹{total}</span>
                            </div>
                          )
                        }
                        return (
                          <div className="pt-2 border-t border-gray-100 mt-2 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-500">{L('Farmer Price', 'రైతు ధర')}</span>
                              <span className="font-semibold text-gray-800">₹{total}</span>
                            </div>
                            {dFee > 0 && (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-gray-500">
                                  {isExtraFarmer
                                    ? L('Extra farmer delivery', 'అదనపు రైతు డెలివరీ')
                                    : L('Delivery charge', 'డెలివరీ ఛార్జ్')}
                                  {isExtraFarmer && (
                                    <span className="block text-[10px] text-gray-400">
                                      {L('added stop for this farmer', 'ఈ రైతు కోసం అదనపు స్టాప్')}
                                    </span>
                                  )}
                                </span>
                                <span className="font-semibold text-gray-800">₹{dFee}</span>
                              </div>
                            )}
                            {transported && (() => {
                              // Cargo (pan India, 2026-11-12): nothing is paid here —
                              // ToPay to the cargo company, or the farmer pays it.
                              const cargo = cargoLinesOf(group)
                              if (cargo.length) {
                                const toPay = parcelPaidBy(cargo) === 'buyer'
                                const { min, short } = cargoShortOf(group)
                                return (
                                  <>
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="text-gray-500">
                                      🚛 {L('Cargo · pan India', 'కార్గో · దేశవ్యాప్తంగా')}
                                      <span className="block text-[10px] text-gray-400">
                                        {toPay ? L('you pay the cargo company on delivery', 'డెలివరీ సమయంలో కార్గో కంపెనీకి మీరు చెల్లిస్తారు') : L('the farmer pays the cargo', 'కార్గో ఖర్చు రైతు భరిస్తారు')}
                                      </span>
                                    </span>
                                    <span className="font-semibold text-gray-800">{toPay ? L('ToPay', 'ToPay') : L('Free', 'ఉచితం')}</span>
                                  </div>
                                  {short > 0 && (
                                    <p className="text-[11px] font-semibold text-red-700 leading-snug">
                                      {(() => { const m = cargoMinMessage(f.farmerName, min, short); return L(m.en, m.te) })()}
                                    </p>
                                  )}
                                  </>
                                )
                              }
                              return (
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-gray-500">
                                    🚚 {L('Transport (farmer’s courier)', 'రవాణా (రైతు కొరియర్)')}
                                    <span className="block text-[10px] text-gray-400">{L('needs an AP / Telangana address', 'ఏపీ / తెలంగాణ చిరునామా అవసరం')}</span>
                                  </span>
                                  <span className="font-semibold text-gray-800">{tFee > 0 ? `₹${tFee}` : L('Free', 'ఉచితం')}</span>
                                </div>
                              )
                            })()}
                            {pFee > 0 && (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-gray-500">{L('Platform fee', 'ప్లాట్‌ఫామ్ ఫీజు')} ({platformFeePercent}%)</span>
                                <span className="font-semibold text-gray-800">₹{pFee}</span>
                              </div>
                            )}
                            <div className="flex items-center justify-between pt-1 border-t border-gray-50">
                              <span className="text-xs font-bold text-gray-700">{L('Total', 'మొత్తం')}</span>
                              <span className="font-extrabold text-gray-900">₹{total + dFee + pFee + tFee}</span>
                            </div>
                          </div>
                        )
                      })()}

                    </div>
                  </div>
                )
              })}

              {/* ── Delivery & pickup details — shown at the end, after the
                    amounts, once the buyer has chosen pickup/delivery per item ── */}
              <div className="bg-gray-50 rounded-2xl p-4 space-y-4">
                <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  {L('Delivery & pickup details', 'డెలివరీ & పికప్ వివరాలు')}
                </p>

                {/* Address — only when at least one item is home delivery */}
                {anyDelivery && (
                  <div className="space-y-3">
                    <p className="text-[11px] font-extrabold text-blue-700 uppercase tracking-wide">
                      🛵 {L('Delivery address', 'డెలివరీ చిరునామా')}
                    </p>
                    {/* Saved address (signed-in buyer who has one): pre-selected
                        card, so nothing to type. "Different address" opens the
                        empty form for this order only. */}
                    {consumer && savedAddr && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={chooseSavedAddress}
                          className={`w-full text-left rounded-xl border-2 px-3 py-2.5 flex gap-2.5 bg-white ${addrChoice === 'saved' ? 'border-green-600' : 'border-gray-200'}`}
                        >
                          <span className={`mt-0.5 w-4 h-4 rounded-full border-2 flex-shrink-0 ${addrChoice === 'saved' ? 'border-green-600 bg-green-600 ring-2 ring-inset ring-white' : 'border-gray-300'}`} />
                          <span className="min-w-0">
                            <span className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide">
                              {L('My saved address', 'నా సేవ్ చేసిన చిరునామా')}
                            </span>
                            <span className="block text-sm text-gray-900 font-semibold leading-snug break-words">{formatAddress(savedAddr)}</span>
                            {savedAddr.altPhone && (
                              <span className="block text-xs text-gray-500 mt-0.5">{L('Alt phone', 'ప్రత్యామ్నాయ ఫోన్')}: +91 {savedAddr.altPhone}</span>
                            )}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={chooseOtherAddress}
                          className={`w-full text-left rounded-xl border-2 px-3 py-2.5 flex items-center gap-2.5 bg-white ${addrChoice === 'other' ? 'border-green-600' : 'border-gray-200'}`}
                        >
                          <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${addrChoice === 'other' ? 'border-green-600 bg-green-600 ring-2 ring-inset ring-white' : 'border-gray-300'}`} />
                          <span className="text-sm font-semibold text-gray-900">{L('Send to a different address', 'వేరే చిరునామాకు పంపండి')}</span>
                        </button>
                        {usingSavedAddress && (
                          <Link href="/consumer/profile" className="inline-block text-xs font-semibold text-green-700 underline">
                            {L('Edit my saved address', 'నా చిరునామా మార్చండి')}
                          </Link>
                        )}
                      </div>
                    )}

                    {!usingSavedAddress && (
                      <AddressFields
                        value={typedAddress}
                        onChange={(a) => { addressTyped.current = true; applyAddress(a) }}
                      />
                    )}

                    {/* No saved address yet: offer to keep this one. */}
                    {consumer && !savedAddr && savedAddrState === 'ready' && (
                      <label className="flex items-center gap-2 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={saveAddressForNext}
                          onChange={(e) => setSaveAddressForNext(e.target.checked)}
                          className="w-4 h-4 accent-green-700"
                        />
                        {L('Save this address for next time', 'తదుపరి సారి కోసం ఈ చిరునామా సేవ్ చేయండి')}
                      </label>
                    )}
                    {deliveryDetailsMissing && (
                      <p className="text-[11px] text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
                        Please fill the full address, city/town and a valid 6-digit pincode.
                      </p>
                    )}
                  </div>
                )}

                {/* Cargo parcel for each farmer that sends by cargo (2026-11-10):
                    the buyer picks a service that works in their area. */}
                {farmerGroups.map((group) => {
                  const f = group[0]
                  const lines = cargoLinesOf(group)
                  if (!lines.length) return null
                  const options = commonCargoServices(lines)
                  const chosen = cargoByFarmer[f.farmerId] ?? ''
                  const toPay = parcelPaidBy(lines) === 'buyer'
                  const { min, short } = cargoShortOf(group)
                  const minMsg = short > 0 ? cargoMinMessage(f.farmerName, min, short) : null
                  return (
                    <div key={`cargo-${f.farmerId}`} className="space-y-1.5">
                      <p className="text-[11px] font-extrabold text-sky-800 uppercase tracking-wide">
                        🚛 {L('Cargo', 'కార్గో')}{farmerGroups.length > 1 ? ` — ${f.farmerName}` : ''}
                      </p>
                      {minMsg && (
                        <p role="alert" className="text-[12px] font-semibold text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 leading-snug">
                          {L(minMsg.en, minMsg.te)}
                        </p>
                      )}
                      {options.length === 0 ? (
                        <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
                          {L('These items go by different cargo services. Please order them separately.', 'ఈ వస్తువులు వేర్వేరు కార్గో సర్వీసుల ద్వారా వెళ్తాయి. దయచేసి వేర్వేరుగా ఆర్డర్ చేయండి.')}
                        </p>
                      ) : (
                        <>
                          <label htmlFor={`cargo-${f.farmerId}`} className="text-[11px] font-bold text-gray-600 uppercase tracking-wide block mb-1">
                            {L('Cargo service near you', 'మీ దగ్గర ఉన్న కార్గో సర్వీస్')}<span className="text-red-500"> *</span>
                          </label>
                          <select
                            id={`cargo-${f.farmerId}`}
                            value={chosen}
                            onChange={(e) => setCargoByFarmer((prev) => ({ ...prev, [f.farmerId]: e.target.value }))}
                            className={`w-full border rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none ${chosen ? 'border-gray-200 focus:border-green-500' : 'border-red-300 focus:border-red-500'}`}
                          >
                            <option value="">{L('Choose a service that has an office in your area', 'మీ ప్రాంతంలో ఆఫీసు ఉన్న సర్వీస్ ఎంచుకోండి')}</option>
                            {options.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                          <p className="text-[11px] text-sky-900 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2 leading-snug">
                            {toPay
                              ? L('ToPay: you pay the cargo company when you collect the parcel. Nothing extra is paid here.', 'ToPay: పార్సెల్ తీసుకునేటప్పుడు కార్గో కంపెనీకి మీరు చెల్లిస్తారు. ఇక్కడ అదనంగా ఏమీ చెల్లించరు.')
                              : L('The farmer pays the cargo — free for you.', 'కార్గో ఖర్చు రైతు భరిస్తారు — మీకు ఉచితం.')}
                          </p>
                          <p className="text-[11px] text-gray-500 leading-snug">
                            {L('None of these near you? Remove the item or choose pickup instead.', 'ఇవేవీ మీ దగ్గర లేవా? వస్తువు తీసివేయండి లేదా పికప్ ఎంచుకోండి.')}
                          </p>
                        </>
                      )}
                    </div>
                  )
                })}

                {/* Pickup point for each farmer that has a pickup item */}
                {farmerGroups.map((group) => {
                  const f = group[0]
                  if (!group.some((it) => deliveryOf(it) === 'self_pickup')) return null
                  const hasNamed = (f.farmerPickupLocations?.length ?? 0) > 0
                  const pickupMissing = hasNamed && !pickupByFarmer[f.farmerId]
                  return (
                    <div key={f.farmerId} className="space-y-1.5">
                      <p className="text-[11px] font-extrabold text-green-700 uppercase tracking-wide">
                        🚶 {L('Pickup', 'పికప్')}{farmerGroups.length > 1 ? ` — ${f.farmerName}` : ''}
                      </p>
                      {hasNamed ? (
                        <>
                          <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide block mb-1">
                            {L('Pickup location', 'పికప్ స్థలం')}<span className="text-red-500"> *</span>
                          </label>
                          <select
                            value={pickupByFarmer[f.farmerId] ?? ''}
                            onChange={(e) =>
                              setPickupByFarmer((prev) => ({ ...prev, [f.farmerId]: e.target.value }))
                            }
                            className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none ${
                              pickupMissing
                                ? 'border-red-300 bg-white focus:border-red-500'
                                : 'border-gray-200 bg-white focus:border-green-500'
                            }`}
                          >
                            <option value="">{L('Select a pickup point', 'స్థలం ఎంచుకోండి')}</option>
                            {f.farmerPickupLocations!.map((loc) => (
                              <option key={loc} value={loc}>{loc}</option>
                            ))}
                          </select>
                          {pickupMissing && (
                            <p className="text-[11px] text-red-600 mt-1">
                              {L('Please choose a pickup point', 'పికప్ స్థలం ఎంచుకోండి')}
                            </p>
                          )}
                          {pickupByFarmer[f.farmerId] && (() => {
                            const chosen = pickupByFarmer[f.farmerId]
                            const lines = formatPickupSlots(f.farmerPickupSlots?.[chosen])
                            // The number to call AT this point — often a shop,
                            // not the farmer. Shown here so the buyer has it
                            // before they set out, not just after ordering.
                            const phone = f.farmerPickupPhones?.[chosen]
                            if (lines.length === 0 && !phone) return null
                            return (
                              <div className="mt-2 bg-green-50 border border-green-100 rounded-xl px-3 py-2">
                                {lines.length > 0 && (
                                  <>
                                    <p className="text-[10px] font-bold text-green-700 uppercase tracking-wide mb-1">
                                      🕒 {L('Pickup timings', 'పికప్ సమయాలు')}
                                    </p>
                                    <ul className="space-y-0.5">
                                      {lines.map((line, i) => (
                                        <li key={i} className="text-[11px] text-green-800 font-medium">{line}</li>
                                      ))}
                                    </ul>
                                  </>
                                )}
                                {phone && (
                                  <p className={`text-[11px] text-green-800 font-medium ${lines.length > 0 ? 'mt-1.5 pt-1.5 border-t border-green-100' : ''}`}>
                                    📞 {L('Call at this point', 'ఈ స్థలంలో ఫోన్')}:{' '}
                                    <a href={`tel:${phone}`} className="underline font-bold">+91 {phone}</a>
                                  </p>
                                )}
                              </div>
                            )
                          })()}
                        </>
                      ) : (
                        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
                          <p className="text-sm font-semibold text-gray-800">
                            📍 {f.farmerVillage || L('At the farm', 'పొలం వద్ద')}
                          </p>
                          <p className="text-[11px] text-gray-600 mt-1 leading-snug">
                            {L('The farmer will confirm the exact pickup point and timing on WhatsApp.', 'ఖచ్చితమైన పికప్ స్థలం, సమయాన్ని రైతు WhatsApp లో నిర్ధారిస్తారు.')}
                          </p>
                        </div>
                      )}

                      {/* Contact number for THIS pickup — the twin of the
                          delivery "Alternate phone" above. The person who
                          collects is often not the person who ordered (a
                          relative, a driver), and the farmer waiting at the
                          point needs someone reachable. Optional: left blank,
                          the farmer falls back to the account phone. */}
                      <div className="pt-1">
                        <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide block mb-1">
                          {L('Pickup contact phone (optional)', 'పికప్ ఫోన్ నంబర్')}
                        </label>
                        <div className="flex gap-2">
                          <span className="flex items-center px-3 bg-white border border-gray-200 rounded-xl text-sm text-gray-600 font-medium">
                            +91
                          </span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            value={pickupPhoneByFarmer[f.farmerId] ?? ''}
                            onChange={(e) =>
                              setPickupPhoneByFarmer((prev) => ({
                                ...prev,
                                [f.farmerId]: e.target.value.replace(/\D/g, '').slice(0, 10),
                              }))
                            }
                            maxLength={10}
                            placeholder={L('Who will collect', 'ఎవరు తీసుకుంటారు')}
                            className="flex-1 border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
                          />
                        </div>
                        {pickupPhoneInvalid(f.farmerId) && (
                          <p className="text-[11px] text-red-600 mt-1">
                            {L('Enter a 10-digit number, or leave it blank.', '10 అంకెల నంబర్ ఇవ్వండి, లేదా ఖాళీగా వదిలేయండి.')}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Payment method selection — COD only shown if at least one farmer accepts it */}
              {(() => {
                const anyFarmerAcceptsCod = farmerGroups.some((g) => liveCodEnabled[g[0].farmerId])
                if (!anyFarmerAcceptsCod && paymentMethod === 'cod') {
                  // Defensive: ensure UPI is selected when no farmer in cart accepts COD
                  setTimeout(() => setPaymentMethod('upi'), 0)
                }
                return (
                  <div className="bg-gray-50 rounded-2xl p-4 space-y-2">
                    <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                      {L('Payment method', 'చెల్లింపు విధానం')}
                    </p>
                    <button
                      onClick={() => setPaymentMethod('upi')}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 text-sm font-bold transition-colors ${
                        paymentMethod === 'upi'
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-gray-200 bg-white text-gray-700'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="text-base">💳</span>
                        {L('Pay Online (UPI / Card)', 'ఆన్‌లైన్ చెల్లింపు (UPI / కార్డ్)')}
                      </span>
                      {paymentMethod === 'upi' && (
                        <span className="text-blue-600 text-base">✓</span>
                      )}
                    </button>
                    {anyFarmerAcceptsCod && (
                      showMorePayment ? (
                        <button
                          onClick={() => setPaymentMethod('cod')}
                          className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 text-sm font-bold transition-colors ${
                            paymentMethod === 'cod'
                              ? 'border-green-600 bg-green-50 text-green-900'
                              : 'border-gray-200 bg-white text-gray-700'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span className="text-base">💵</span>
                            <span className="text-left">
                              {L('Cash on Delivery', 'నగదు చెల్లింపు')}
                              {codDepositPercent > 0 && (
                                <span className="block text-[10px] font-semibold text-gray-500">
                                  {L(
                                    `Pay ${codDepositPercent}% now, rest in cash`,
                                    `ఇప్పుడు ${codDepositPercent}% చెల్లించండి, మిగతాది నగదు`,
                                  )}
                                </span>
                              )}
                            </span>
                          </span>
                          {paymentMethod === 'cod' && (
                            <span className="text-green-600 text-base">✓</span>
                          )}
                        </button>
                      ) : (
                        <button
                          onClick={() => setShowMorePayment(true)}
                          className="w-full text-xs text-gray-400 py-1 text-center active:text-gray-600"
                        >
                          {L('+ More options', 'మరిన్ని ఎంపికలు')}
                        </button>
                      )
                    )}
                  </div>
                )
              })()}

              {/* Place order. Online payment settles the WHOLE cart in ONE
                  Razorpay checkout — even across farmers (funds go to the
                  platform, which then settles each farmer), so a multi-farmer
                  cart pays once. COD has no payment to combine, so it stays a
                  per-farmer action. */}
              <div className="space-y-3">
                {paymentMethod === 'upi' ? (() => {
                  // Cart-wide total (farmer price + platform fee) for the single
                  // combined pay button.
                  const cartSubtotal = Math.round(items.reduce((s, it) => s + (it.pricePerKg ?? 0) * it.qty, 0))
                  const cartFee = items.reduce((s, it) => s + computePlatformFee((it.pricePerKg ?? 0) * it.qty, platformFeePercent), 0)
                  const anyPickupMissing = farmerGroups.some((g) => {
                    const f = g[0]
                    const groupHasPickup = g.some((it) => deliveryOf(it) === 'self_pickup')
                    return groupHasPickup && (f.farmerPickupLocations?.length ?? 0) > 0 && !pickupByFarmer[f.farmerId]
                  })
                  const disabled = detailsMissing || anyPickupMissing || payingOnline != null
                  const single = farmerGroups.length === 1
                  return (
                    <button
                      onClick={() => requireAuth(() => (single ? handleRazorpayOrderFarmer(farmerGroups[0]) : handleRazorpayOrderAll()))}
                      disabled={disabled}
                      className={`w-full font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 ${
                        detailsMissing || anyPickupMissing
                          ? 'bg-gray-200 text-gray-500'
                          : 'bg-blue-600 text-white active:bg-blue-700 disabled:opacity-50'
                      }`}
                    >
                      {confirmingPay ? L('Confirming payment...', 'చెల్లింపు ధృవీకరిస్తోంది...') : payingOnline != null ? L('Opening payment...', 'చెల్లింపు తెరుస్తోంది...') : `💳 Order & Pay ₹${cartSubtotal + cartFee}`}
                    </button>
                  )
                })() : (
                  farmerGroups.map((group) => {
                    const f = group[0]
                    const sent = sentFarmers[f.farmerId]
                    const groupHasPickup = group.some((it) => deliveryOf(it) === 'self_pickup')
                    const pickupMissing =
                      groupHasPickup && (f.farmerPickupLocations?.length ?? 0) > 0 && !pickupByFarmer[f.farmerId]
                    const groupDetailsMissing = detailsMissing || pickupMissing
                    const farmerCodOk = liveCodEnabled[f.farmerId] === true
                    return (
                      <div key={f.farmerId} className="space-y-1">
                        {farmerGroups.length > 1 && (
                          <p className="text-[11px] font-bold text-gray-500">🧑‍🌾 {f.farmerName}</p>
                        )}
                        {!farmerCodOk ? (
                          <p className="text-[12px] text-amber-700 bg-amber-50 rounded-xl px-3 py-2.5 text-center">
                            {L('This farmer accepts UPI only. Switch above.', 'ఈ రైతు UPI మాత్రమే అంగీకరిస్తారు.')}
                          </p>
                        ) : (
                          <button
                            onClick={() => requireAuth(() => handleCodOrderFarmer(group))}
                            disabled={groupDetailsMissing}
                            className={`w-full font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 ${
                              sent
                                ? 'bg-green-100 text-green-800'
                                : groupDetailsMissing
                                  ? 'bg-gray-200 text-gray-500'
                                  : 'bg-green-700 text-white active:bg-green-800'
                            }`}
                          >
                            {sent ? (
                              <>✓ Order placed</>
                            ) : (
                              <>✓ Place order with {f.farmerName.split(' ')[0] || 'farmer'}</>
                            )}
                          </button>
                        )}
                        {/* The deposit is forfeited if the buyer cancels. That is
                            the point of it, but it must be said plainly BEFORE
                            they pay — not discovered at cancellation. */}
                        {farmerCodOk && !sent && codDepositPercent > 0 && (
                          <p className="text-[11px] text-gray-500 leading-snug px-1">
                            {L(
                              `You'll pay a ${codDepositPercent}% deposit online now and the rest in cash on delivery. The deposit is not refunded if you cancel, but is refunded in full if the farmer cannot fulfil your order.`,
                              `మీరు ఇప్పుడు ${codDepositPercent}% డిపాజిట్ ఆన్‌లైన్‌లో చెల్లిస్తారు, మిగతాది డెలివరీ సమయంలో నగదు. మీరు రద్దు చేస్తే డిపాజిట్ తిరిగి ఇవ్వబడదు; రైతు ఆర్డర్ పూర్తి చేయలేకపోతే పూర్తిగా తిరిగి ఇవ్వబడుతుంది.`,
                            )}
                          </p>
                        )}
                      </div>
                    )
                  })
                )}
                {/* Cancel closes the cart without removing items. */}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full px-4 py-3 rounded-xl text-sm font-bold border border-gray-300 text-gray-700 active:bg-gray-50"
                >
                  {L('Cancel', 'రద్దు')}
                </button>
              </div>

              {farmerGroups.length > 1 && (
                <p className="text-xs text-gray-500 text-center px-4 leading-snug">
                  {L('Each farmer is notified separately, since each farm handles its own pickup.', 'ప్రతి రైతుకు విడివిడిగా తెలియజేస్తాము.')}
                </p>
              )}

              <button
                onClick={clear}
                className="w-full text-sm text-gray-500 underline pt-2"
              >
                {L('Clear cart', 'బుట్ట ఖాళీ చేయండి')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// A tap-to-type quantity field. Shows the current qty (e.g. "50 kg") but the
// number is an editable input, so a buyer wanting 50 kg types it instead of
// pressing + forty-nine times. Commits on blur / Enter, clamped to [1, max].
// The unit label sits outside the input and inherits the caller's text styling.
export function EditableQty({
  qty,
  unit = 'kg',
  max,
  step = DEFAULT_STEP,
  onChange,
  inputClassName = '',
  unitClassName = '',
}: {
  qty: number
  unit?: string
  max?: number | null
  /** Smallest sellable quantity. A typed value is snapped onto this grid. */
  step?: number
  onChange: (n: number) => void
  inputClassName?: string
  unitClassName?: string
}) {
  const { L } = useLang()
  const [text, setText] = useState(formatQty(qty))
  const focused = useRef(false)
  // Below a kilo it reads "500 g" (owner, 2026-12-22). While typing it is back
  // in kg, so "2" means 2 kg and never 2 g.
  const [editing, setEditing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editing) inputRef.current?.select() }, [editing])
  const small = !editing && qty > 0 && qty < 1 ? smallUnitOf(unit) : null
  const shown = small ? formatQty(roundQty(qty * 1000)) : text
  // Keep the field in sync with the cart when the change came from elsewhere
  // (− / + buttons, another card), but never clobber what the user is typing.
  useEffect(() => {
    if (!focused.current) setText(formatQty(qty))
  }, [qty])

  // A part-unit step means the field has to accept a decimal point. Only one,
  // and only when the step is actually fractional — on a whole-unit listing
  // typing "1.5" should stay impossible.
  const fractional = step > 0 && !Number.isInteger(step)
  const sanitize = (raw: string) => {
    const cleaned = fractional ? raw.replace(/[^0-9.]/g, '') : raw.replace(/[^0-9]/g, '')
    if (!fractional) return cleaned
    const [head, ...rest] = cleaned.split('.')
    return rest.length ? `${head}.${rest.join('')}` : head
  }

  const commit = () => {
    // Snap rather than floor: "0.4" on a 250 g step is 0.5, not a half-step
    // order nobody can weigh out.
    const n = snapToStep(Number(text), step, max)
    setText(formatQty(n))
    if (n !== qty) onChange(n)
  }

  return (
    <span
      className="inline-flex items-baseline gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        type="text"
        inputMode={fractional ? 'decimal' : 'numeric'}
        pattern={fractional ? '[0-9.]*' : '[0-9]*'}
        ref={inputRef}
        value={shown}
        aria-label={L('Quantity', 'పరిమాణం')}
        onFocus={() => { focused.current = true; setEditing(true) }}
        onChange={(e) => setText(sanitize(e.target.value))}
        onBlur={() => { focused.current = false; setEditing(false); commit() }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur() }}
        style={{ width: `${Math.max(String(shown).length, 1) + 1}ch`, borderBottom: '1px dotted currentColor' }}
        className={`text-center bg-transparent outline-none p-0 ${inputClassName}`}
      />
      <span className={unitClassName}>{small ? L(small.en, small.te) : unit}</span>
    </span>
  )
}

function QtyStepper({
  qty,
  onDec,
  onInc,
  onSet,
  unit = 'kg',
  maxQty,
  step = DEFAULT_STEP,
}: {
  qty: number
  onDec: () => void
  onInc: () => void
  onSet: (n: number) => void
  unit?: string
  maxQty?: number
  step?: number
}) {
  const { L } = useLang()
  const atMax = maxQty != null && qty >= maxQty
  return (
    <div className="flex items-center border border-gray-200 rounded-full">
      <button
        onClick={onDec}
        className="w-8 h-8 text-lg text-gray-700 flex items-center justify-center active:bg-gray-100 rounded-l-full"
        aria-label={L('Decrease', 'తగ్గించు')}
      >
        −
      </button>
      <span className="w-16 text-center font-bold text-sm text-gray-900 flex items-center justify-center">
        <EditableQty qty={qty} unit={unit} max={maxQty} step={step} onChange={onSet} />
      </span>
      <button
        onClick={onInc}
        disabled={atMax}
        className={`w-8 h-8 text-lg flex items-center justify-center rounded-r-full ${
          atMax
            ? 'text-gray-300 cursor-not-allowed'
            : 'text-gray-700 active:bg-gray-100'
        }`}
        aria-label={L('Increase', 'పెంచు')}
      >
        +
      </button>
    </div>
  )
}

export function CartIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  )
}

function WhatsAppIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  )
}
