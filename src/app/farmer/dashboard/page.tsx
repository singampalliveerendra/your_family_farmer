'use client'

import { newFarmerSlug, slugHasPhone } from '@/lib/farmerSlug'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { parseDeliveryMode, type DeliveryMode } from '@/lib/fulfillment'
import { methodLabel } from '@/lib/produceLabels'
import { useOrderPolling } from '@/lib/useOrderPolling'
import { FARMER_PUBLIC_COLUMNS } from '@/lib/farmerColumns'
import Link from 'next/link'
import NextImage from 'next/image'
import LanguageToggle from '@/components/LanguageToggle'
import BuyerViewSwitch from '@/components/farmer/BuyerViewSwitch'
import { SELLER_OPEN_EVENT, SELLER_VIEW_EVENT } from '@/lib/bottomNav'
import DefaultDashboardSetting from '@/components/DefaultDashboardSetting'
import SellerSwitchRole from '@/components/farmer/SellerSwitchRole'
import { clearBuyerView, readBuyerView } from '@/lib/buyerView'
import { writeSellerType } from '@/lib/defaultLang'
import { clearCachedConsumer } from '@/lib/ConsumerAuthContext'
import { useLang } from '@/lib/LanguageContext'
import { compressImage } from '@/lib/compressImage'
import { photosFromSaved, resolvePhotoUrls, type PhotoItem } from '@/lib/photoList'
import PhotoPicker from '@/components/PhotoPicker'
import { ExtraCard, ProducePicker, ReviewRow, WizardNav, WizardProgress } from '@/components/ProduceWizard'
import { firstFailingStep, firstWizardStep, nextWizardStep, prevWizardStep, wizardSteps, PHOTO_REQUIRED, type WizardStep } from '@/lib/produceWizard'
import type { CatalogItem } from '@/lib/produceCatalog'
import SellHowFields, { perUnitPriceRow, type RetailSellForm } from '@/components/SellHowFields'
import { PACKS_NOT_READY, isPackColumnMissing, legacyColumnsForPack, listPriceLabel, resolveRetailPack, retailPackFormFromRow, unitAllowsRetailPacks, type PackTierForm } from '@/lib/packPricing'
import LocationSearch from '@/components/LocationSearch'
import {
  normalizePickupSchedule, emptyPickupSlot, normalizePickupPhones,
  type PickupSchedule, type PickupPhones,
} from '@/lib/pickup-slots'
import { type FarmerOrder as Order, isResolved } from '@/components/farmer/OrderCard'
import DemandSupplyChart from '@/components/DemandSupplyChart'
import { type CropBalance } from '@/lib/demand-supply'
import HarvestManager from '@/components/HarvestManager'
import PayoutDetailsForm from '@/components/farmer/PayoutDetailsForm'
import SourceFarmerPicker, { useSourceFarmers } from '@/components/SourceFarmerPicker'
import { isLikelyUrl, normalizeUrl, linkHost } from '@/lib/links'
import { cleanOtherLinks, MAX_LINK_LABEL, MAX_LINK_URL, MAX_OTHER_LINKS, type OtherLink } from '@/lib/farmerLinks'
import { formatQty, stepUp, stepDown } from '@/lib/saleStep'
import { isMissingColumnError } from '@/lib/missingColumn'
import { previewNum, resolveSaleStep, previewAvailability, previewTiers, type PreviewTier } from '@/lib/previewModel'
import { buyMoreTiers } from '@/lib/priceTiers'
import { formatHarvestDate, nextHarvestDate } from '@/lib/harvestSchedule'
import { localizeName, localizeUnit } from '@/lib/localizeName'
import ShareProduceButton from '@/components/farmer/ShareProduceButton'
import WholesaleLowStockAlerts from '@/components/farmer/WholesaleLowStockAlerts'
import SubscriptionStatusCard from '@/components/farmer/SubscriptionStatusCard'
import HiddenFromBuyersTag, { useHiddenFromBuyers } from '@/components/farmer/HiddenFromBuyersTag'
import { sellingLockText } from '@/lib/sellingLock'
import { uploadFarmImage } from '@/lib/farmImageUpload'
import { useBackToClose } from '@/lib/useBackToClose'
import DeliveryFields from '@/components/DeliveryFields'
import PickupPointsEditor from '@/components/farmer/PickupPointsEditor'
import { DeliverySettingsCard, DeliverySettingsSummary } from '@/components/DeliverySettings'
import type { DeliverySettings } from '@/lib/deliverySettings'
import { COURIER_NOT_READY, courierFormFromRow, isCourierColumnMissing, resolveCourier, type CourierForm } from '@/lib/courierOptions'
import { clearDraft, draftHasContent, draftKey, draftPhotos, readDraft, writeDraft } from '@/lib/formDraft'
import {
  wholesaleFormFromRow, resolveWholesaleForm, needsRetailPrice, offersRetail, bothPricesError, SALE_MODE_LABELS,
  isWholesaleColumnMissing, missingColumnAction, withoutWholesale, wholesaleColumnsToSend, WHOLESALE_NOT_READY,
  type WholesaleForm, type SaleMode,
} from '@/lib/wholesale'
import {
  clearFarmerLocalSession,
  farmerFetch,
  isFarmerSessionExpired,
  requireFarmerSession,
} from '@/lib/farmer-auth-client'

type Farmer = {
  id: string
  name: string
  slug: string
  village: string
  district: string
  phone: string
  method: string
  region_slug: string
  rating_avg: number | null
  buyer_count: number
  farming_since_year: number | null
  farm_size_acres: number | null
  soil_organic_carbon: number | null
  soil_ph: number | null
  water_source: string | null
  story_quote: string | null
  pickup_locations: string[] | null
  pickup_location_phones?: unknown
  farm_address: string | null
  facebook_url?: string | null
  instagram_url?: string | null
  youtube_url?: string | null
  /** Extra links ("+ Add another link"). Absent on a database without the column. */
  other_links?: OtherLink[]
  cover_photo_url: string | null
  photo_url: string | null
  pesticide_cert_url: string | null
  // Aggregator-only. account_type defaults to 'farmer' for every existing row,
  // so these are absent on an ordinary farmer and every read must tolerate it.
  account_type?: string | null
  approval_status?: string | null
  contact_person?: string | null
  how_we_aggregate?: string | null
  business_cert_url?: string | null
  organic_certificate_url?: string | null
  pickup_slots: unknown
  lat: number | null
  lng: number | null
  location_name: string | null
  upi_id: string | null
  upi_qr_code_url: string | null
  cod_enabled: boolean | null
}

// An open crop request raised by a consumer in this farmer's area. The chart
// below only shows totals; farmers also need the individual asks — with a phone
// number — because the consumer form promises "they'll reach out when available".
type DemandRequest = {
  id: string
  crop_name: string
  quantity_kg: number | null
  needed_by_date: string | null
  delivery_location: string | null
  requester_name: string | null
  requester_phone: string | null
  created_at: string
}

// Demand-vs-supply rows for the area chart come from /api/demand-supply.

type ListingRow = {
  id: string
  name: string
  variety: string | null
  emoji: string | null
  status: string
  method: string | null
  stock_qty: number | null
  price_tier_1_price: number | null
  price_tier_1_qty: number | null
  /** Smallest sellable quantity, in this listing's unit. Null = 1. */
  sale_step?: number | null
  price_tier_2_price: number | null
  price_tier_2_qty: number | null
  price_tier_3_price: number | null
  description: string | null
  image_url: string | null
  image_urls: string[] | null
  category: string | null
  brix: number | null
  soil_organic_carbon: number | null
  soil_ph: number | null
  pesticide_result: string | null
  how_we_grow: string | null
  video_url?: string | null
  unit: string | null
  availability_from: string | null
  availability_to: string | null
  harvest_frequency: string | null
  harvest_frequency_count: number | null
  harvest_date: string | null
  shelf_life_days: number | null
  delivery_mode: string | null
  delivery_charge: number | null
  delivery_radius_km: number | null
  // Aggregators only: which of their source farmers grows this produce. Every
  // harvest logged against the listing inherits it.
  source_farmer_id?: string | null
  // Wholesale (scripts/wholesale-migration.sql). Absent before that migration.
  sale_mode?: string | null
  wholesale_price?: number | null
  wholesale_min_qty?: number | null
  wholesale_pack_size?: number | null
  wholesale_transport_states?: string[] | null
  created_at: string
}

// Lightweight listing shape for the dashboard's inline "Your produce" section
// (the Manage Listings modal loads the full ListingRow separately).
type DashboardListing = {
  id: string
  name: string
  emoji: string | null
  status: string
  price_tier_1_price: number | null
  unit: string | null
  stock_qty: number | null
  rating_avg: number | null
  review_count: number | null
}

// The Order shape, DeliveryStatus and isResolved() now live in the shared
// farmer OrderCard component and are imported above.

// Every column FarmerOrder needs, as ONE single-quoted literal. It must stay a
// literal: joining or concatenating widens the type to `string`, which makes
// supabase-js degrade every consumer to GenericStringError (the same trap
// src/lib/farmerColumns.ts documents for farmers).
const FARMER_ORDER_COLUMNS =
  'id, farmer_id, order_code, produce_listing_id, harvest_id, harvest:harvests(harvested_at, shelf_life_days), produce_name, quantity, unit, total_price, delivery_fee, platform_fee, buyer_name, buyer_phone, pickup_location, pickup_phone, status, payment_method, payment_status, cod_deposit, cod_balance_due, utr_number, decline_reason, refund_status, refund_amount, refunded_at, delivery_type, delivery_status, delivery_boy_id, assigned_at, picked_up_at, out_for_delivery_at, delivered_at, collected_at, shipped_at, received_at, fulfillment_date, created_at, acknowledged_at'

const UNIT_OPTIONS = (L: (en: string, te: string) => string) => [
  { value: 'kg', label: 'kg' },
  { value: 'gram', label: 'gram' },
  { value: 'piece', label: L('piece', 'నగ') },
  { value: 'bunch', label: L('bunch', 'కట్ట') },
  { value: 'litre', label: 'litre' },
]

type PreviewData = {
  name: string
  variety: string
  emoji: string
  price: string
  method: string
  stock: string
  // The page prices and counts stock in the listing's OWN unit. Hardcoding kg
  // here showed a gram listing as "₹5/kg · 4 kg left", which is not what any
  // buyer would see — and is exactly the number a farmer would price against.
  unit: string
  step: number
  // Cover photo first, then the extra photos — the order the buyer's gallery
  // swipes through. A just-picked file is a blob: URL, a saved one an https one.
  // The preview used to show the emoji even when a photo was attached, which hid
  // the single thing a farmer most wants to check before publishing.
  images: string[]
  // Everything below is on the buyer's PAGE but was absent from the old card
  // preview: the tier table, the details chips, the story fields, the seller.
  tier1Qty: string
  price2: string
  tier2Qty: string
  price3: string
  category: string
  brix: string
  soilPh: string
  pesticide: string
  description: string
  howWeGrow: string
  videoUrl: string
  farmerName: string
  farmerVillage: string
  isAggregator: boolean
}

// 📦 is a generic L('Other', 'ఇతర') icon so a farmer can list any produce
// even when no specific icon exists. Keep it last in the picker.
const EMOJI_OPTIONS = ['🍅', '🍌', '🥭', '🫑', '🥬', '🍆', '🥕', '🌽', '🧅', '🧄', '🥦', '🌿', '🍓', '🫒', '🌾', '🥥', '📦']

const isProfileComplete = (f: Farmer | null) =>
  !!f && f.name?.trim().length > 0 && f.village?.trim().length > 0

export default function FarmerDashboard() {
  const router = useRouter()
  const { tx, L } = useLang()
  // Mounted at BOTH /farmer/dashboard and /aggregator/dashboard. The pathname is
  // how the one component knows which address it was reached at, so a seller who
  // arrives at the wrong one — from login, a bookmark, a shared link — gets sent
  // to theirs instead of seeing the other role's wording.
  const pathname = usePathname()
  const [farmer, setFarmer] = useState<Farmer | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [listings, setListings] = useState<DashboardListing[]>([])
  const [pendingOrders, setPendingOrders] = useState<Order[]>([])
  const [todayCount, setTodayCount] = useState(0)
  const [approvedCount, setApprovedCount] = useState(0)
  const [totalRevenue, setTotalRevenue] = useState(0)
  const [supplyDemand, setSupplyDemand] = useState<CropBalance[]>([])
  const [demandRequests, setDemandRequests] = useState<DemandRequest[]>([])
  const [monthlyRevenue, setMonthlyRevenue] = useState(0)
  const [monthlyOrderCount, setMonthlyOrderCount] = useState(0)
  const [weeklyEarnings, setWeeklyEarnings] = useState<number[]>([0, 0, 0, 0])
  const [showForm, setShowForm] = useState(false)
  // Which way of selling a NEW produce form starts on: 'wholesale' from Sell bulk.
  const [formSaleMode, setFormSaleMode] = useState<SaleMode | null>(null)
  const [showProfileEdit, setShowProfileEdit] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  // Phone Back closes the Settings sheet, not the dashboard.
  useBackToClose(showSettings, () => setShowSettings(false))
  // A new produce left half-filled when the page reloaded (Android closes the
  // tab while the camera app is open): open the form again, filled in.
  useEffect(() => {
    if (!farmer?.id || !isProfileComplete(farmer)) return
    if (!readDraft(draftKey('produce', farmer.id, null))) return
    setFormSaleMode(null)
    setShowForm(true)
    setTimeout(() => document.getElementById('yff-produce-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    // Once per seller, when the dashboard has loaded them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmer?.id])
  const [showListings, setShowListings] = useState(false)
  // "Add more stock" on a wholesale low-stock alert opens that produce's edit
  // form inside Manage Listings; the key reloads the alerts after a save.
  const [openListingId, setOpenListingId] = useState<string | null>(null)
  const [lowStockKey, setLowStockKey] = useState(0)

  // ?edit=profile opens the profile modal straight away — the "Edit profile"
  // button on the farmer's own public page links here. Read off
  // window.location rather than useSearchParams so this page needs no Suspense
  // boundary. The param is stripped afterwards, so a refresh (or a Back) doesn't
  // reopen the modal the farmer just closed.
  // ?view=produce / ?view=settings do the same for the bottom bar's Produce and
  // Settings tabs when they are tapped from another page (e.g. Orders).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const view = q.get('view')
    if (q.get('edit') !== 'profile' && view !== 'settings' && view !== 'produce') return
    if (view === 'produce') setShowListings(true)
    else if (view === 'settings') setShowSettings(true)
    else setShowProfileEdit(true)
    window.history.replaceState(null, '', window.location.pathname)
  }, [])

  // The bottom bar on this page asks for a sheet directly (no navigation), and
  // is told which one is open so the matching tab stays lit.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const tab = (e as CustomEvent<string>).detail
      if (tab === 'produce') { setShowProfileEdit(false); setShowSettings(false); setShowListings(true) }
      if (tab === 'settings') { setShowProfileEdit(false); setShowListings(false); setShowSettings(true) }
    }
    window.addEventListener(SELLER_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(SELLER_OPEN_EVENT, onOpen)
  }, [])
  useEffect(() => {
    // Editing the profile is reached from Settings, so Settings stays lit.
    const view = showListings ? 'produce' : (showSettings || showProfileEdit) ? 'settings' : null
    window.dispatchEvent(new CustomEvent(SELLER_VIEW_EVENT, { detail: view }))
  }, [showListings, showSettings, showProfileEdit])

  // Just the orders and the figures built from them — what actually changes
  // while the dashboard sits open. The 25 s poll and coming back to the tab
  // call ONLY this: they used to re-run the whole dashboard (session check,
  // profile, listings, demand chart, crop requests), three server calls every
  // 25 seconds per open dashboard, to pick up a new order.
  const ordersEtag = useRef<{ url: string; tag: string } | null>(null)
  const loadOrders = useCallback(async () => {
    const monthStart = new Date()
    monthStart.setDate(1)
    monthStart.setHours(0, 0, 0, 0)

    // Local midnight today — matches the Orders page ?time=today window.
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)

    // The farmer id comes from the session cookie. `todayStart`/`monthStart`
    // are the FARMER's local midnight, so they are passed up rather than
    // recomputed server-side, where the clock is UTC.
    const ordersUrl = `/api/farmer/orders?scope=active&todayStart=${encodeURIComponent(todayStart.toISOString())}&monthStart=${encodeURIComponent(monthStart.toISOString())}`
    // farmerFetch: a login that expired while the dashboard sat open is sent to
    // the login page, as the full reload used to do on every poll.
    // The fingerprint goes back with each poll: an unchanged answer is an empty
    // 304 (src/lib/etag.ts). It is tied to the URL, which carries today's and
    // this month's start, so a new day is always a fresh full answer.
    const sent = ordersEtag.current?.url === ordersUrl ? ordersEtag.current.tag : null
    const r = await farmerFetch(ordersUrl, {
      headers: sent ? { 'If-None-Match': sent } : undefined,
    }).catch(() => null)
    if (r?.status === 304) return
    const ordersRes = r?.ok ? await r.json().catch(() => null) : null
    // A failed poll keeps what is on screen rather than blanking the counts.
    if (!ordersRes) return
    const tag = r?.headers.get('ETag')
    ordersEtag.current = tag ? { url: ordersUrl, tag } : null

    // Drop approved orders that are already resolved (collected / delivered).
    const activeOrders = ((ordersRes?.orders ?? []) as Order[]).filter((o) => !isResolved(o))
    setPendingOrders(activeOrders)
    setTodayCount(ordersRes?.todayCount ?? 0)
    const approved = (ordersRes?.weekOrders ?? []) as Array<{ total_price: number | null }>
    setApprovedCount(approved.length)
    setTotalRevenue(approved.reduce((sum, o) => sum + (o.total_price ?? 0), 0))

    // Monthly earnings
    const monthly = (ordersRes?.monthOrders ?? []) as Array<{ total_price: number | null; created_at: string }>
    setMonthlyRevenue(monthly.reduce((sum, o) => sum + (o.total_price ?? 0), 0))
    setMonthlyOrderCount(monthly.length)

    // Break into 4 weekly buckets (days 1-7, 8-14, 15-21, 22+)
    const weeks = [0, 0, 0, 0]
    for (const o of monthly) {
      const day = new Date(o.created_at).getDate()
      const bucket = day <= 7 ? 0 : day <= 14 ? 1 : day <= 21 ? 2 : 3
      weeks[bucket] += o.total_price ?? 0
    }
    setWeeklyEarnings(weeks)
  }, [])

  const loadDashboard = useCallback(async () => {
    // Cookie-verified: a farmer whose session died must land on the login page,
    // not on a dashboard whose every action answers "Please log in."
    const farmerId = await requireFarmerSession()
    if (!farmerId) return

    // The seller's OWN profile, from the server: since the security fix
    // (2026-11-04) phone, farm address and location are no longer readable
    // with the public key.
    const profileRes = await farmerFetch('/api/farmer/profile').catch(() => null)
    const farmerData = profileRes?.ok ? ((await profileRes.json().catch(() => null))?.farmer as Farmer | null) : null

    if (!farmerData) { setNotFound(true); setLoading(false); return }
    setFarmer(farmerData)

    // Orders come from the authenticated route (see loadOrders); listings
    // still read the public catalogue with the anon key.
    const [listingsRes] = await Promise.all([
      // Full (lightweight) listing rows so the dashboard can show them inline
      // with a quick suspend/resume; the active-listings count is derived below.
      supabase.from('produce_listings').select('id, name, emoji, status, price_tier_1_price, unit, stock_qty, rating_avg, review_count').eq('farmer_id', farmerData.id).order('created_at', { ascending: false }),
      loadOrders(),
    ])

    setListings((listingsRes.data ?? []) as DashboardListing[])

    // Demand vs supply across the whole area (all farmers' orders + intents vs
    // all farmers' available produce), computed server-side with the service role.
    const dsRes = await fetch(
      `/api/demand-supply?region=${encodeURIComponent(farmerData.region_slug)}`,
    ).catch(() => null)
    if (dsRes?.ok) {
      const json = await dsRes.json().catch(() => ({}))
      setSupplyDemand(((json.crops ?? []) as CropBalance[]).slice(0, 6))
    } else {
      setSupplyDemand([])
    }

    // The individual open requests behind those demand bars.
    // Through the server: buyers' phones are no longer public (security fix).
    const intentsRes = await farmerFetch('/api/farmer/demand-requests').catch(() => null)
    const intents = intentsRes?.ok ? (await intentsRes.json().catch(() => null))?.requests : null
    setDemandRequests((intents ?? []) as DemandRequest[])

    setLoading(false)
  }, [loadOrders])

  useEffect(() => { loadDashboard() }, [loadDashboard])

  // Send each seller to their own URL. Login, old bookmarks and shared links all
  // point at /farmer/dashboard, so an aggregator would otherwise sit on a page
  // calling itself the farmer dashboard. replace(), not push(), so Back doesn't
  // bounce them straight into the redirect again.
  useEffect(() => {
    if (!farmer) return
    const isAgg = farmer.account_type === 'aggregator'
    writeSellerType(isAgg ? 'aggregator' : 'farmer') // default language
    if (isAgg && pathname === '/farmer/dashboard') router.replace('/aggregator/dashboard')
    else if (!isAgg && pathname === '/aggregator/dashboard') router.replace('/farmer/dashboard')
  }, [farmer, pathname, router])

  // Auto-open the profile edit modal the first time an incomplete farmer lands here.
  useEffect(() => {
    if (!loading && farmer && !isProfileComplete(farmer)) {
      setShowProfileEdit(true)
    }
  }, [loading, farmer])

  // Realtime subscription: new orders + payment status changes.
  // Replaces the old "consumer opens WhatsApp to notify farmer" flow.
  // Fires a browser notification when:
  //   - A new pending order is inserted
  //   - An existing order's payment_status flips to payment_claimed (incl. retries)
  // New-order / status-change notifications.
  //
  // This used to ride on a Supabase realtime subscription, which read `orders`
  // with the anon key. That key can no longer see the table (the whole point of
  // the lockdown), and postgres_changes on an unreadable table simply goes
  // quiet — no error on the channel — so the farmer would have stopped being
  // told about new orders with nothing to show why.
  //
  // Instead we diff each poll against the previous snapshot. The transitions we
  // care about are exactly the ones the realtime handlers watched for: a new
  // pending order, a buyer cancelling, a buyer claiming payment, and a buyer
  // confirming receipt.
  const prevOrdersRef = useRef<Map<string, Order> | null>(null)
  useEffect(() => {
    if (!farmer) return

    const fireNotification = (title: string, body: string) => {
      if (typeof window === 'undefined') return
      if (!('Notification' in window)) return
      if (Notification.permission !== 'granted') return
      try {
        new Notification(title, { body, icon: '/icon-192.png', tag: 'yff-order' })
      } catch { /* some browsers throw on background tabs — ignore */ }
    }

    const prev = prevOrdersRef.current
    const next = new Map(pendingOrders.map((o) => [o.id, o]))

    // First load after mount seeds the baseline: everything already on screen is
    // pre-existing, not news.
    if (prev === null) { prevOrdersRef.current = next; return }

    for (const [id, row] of next) {
      const before = prev.get(id)
      if (!before) {
        // Newly appeared in the active list.
        if (row.status === 'pending') {
          fireNotification(
            `New order from ${row.buyer_name ?? 'buyer'}`,
            `${row.produce_name ?? ''} ${row.quantity ?? ''} ${row.unit ?? ''}${row.total_price ? ` · ₹${row.total_price}` : ''}`.trim(),
          )
        }
        continue
      }
      if (row.status === 'cancelled' && before.status !== 'cancelled') {
        fireNotification(
          L('Order cancelled by buyer', 'కొనుగోలుదారు ఆర్డర్ రద్దు చేశారు'),
          `${row.buyer_name ?? L('Buyer', 'కొనుగోలుదారు')} ${L('cancelled', 'రద్దు చేశారు')} ${row.produce_name ?? L('an order', 'ఒక ఆర్డర్')}`,
        )
      }
      const becameClaimed =
        (row.payment_status === 'payment_claimed' || row.payment_status === 'pending_confirmation')
        && before.payment_status !== row.payment_status
      if (becameClaimed) {
        fireNotification(
          L('Buyer paid — verify payment', 'కొనుగోలుదారు చెల్లించారు — ధృవీకరించండి'),
          `${row.buyer_name ?? L('Buyer', 'కొనుగోలుదారు')} ${L('sent', 'పంపారు')} ₹${row.total_price ?? '?'} — ${row.produce_name ?? L('order', 'ఆర్డర్')}`,
        )
      }
    }

    // Dropped out of the active list: the only one worth surfacing is a buyer
    // confirming receipt, which would otherwise slip straight into history.
    for (const [id, before] of prev) {
      if (next.has(id)) continue
      if (before.received_at) continue
      fireNotification(
        L('Order received ✓', 'అందుకున్నారు'),
        `${before.buyer_name ?? L('Buyer', 'కొనుగోలుదారు')} ${L('confirmed they received', 'అందినట్టు నిర్ధారించారు')} ${before.produce_name ?? L('the order', 'ఆర్డర్')}`,
      )
    }

    prevOrdersRef.current = next
  }, [farmer, pendingOrders, L])

  // Poll for order changes while the tab is visible (replaces realtime). The
  // hook also refreshes once when the tab becomes visible again, which covers
  // a farmer coming back from another app.
  useOrderPolling(() => { loadOrders() }, !!farmer)

  const handleLogout = async () => {
    // Drop the server cookie too — clearing localStorage alone leaves a live
    // session behind on the device.
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => null)
    clearFarmerLocalSession()
    writeSellerType(null)
    // That route also drops a buyer session borrowed through the buyer-view
    // switch. Clear its client-side copy here so the shop doesn't go on showing
    // this seller as a signed-in buyer until the next revalidation.
    if (readBuyerView()) {
      clearBuyerView()
      clearCachedConsumer()
    }
    // Back to the login this seller actually uses. Taken from the pathname
    // rather than `farmer`, which is null on the not-found screen that also
    // calls this.
    router.replace(pathname.startsWith('/aggregator') ? '/aggregator/login' : '/farmer/login')
  }

  if (loading) return <LoadingScreen />
  if (notFound) return <FarmerNotFound onLogout={handleLogout} />

  // The list now also holds approved-but-unresolved orders; the stat card should
  // still reflect only the orders that genuinely need a response.
  const pendingCount = pendingOrders.filter((o) => o.status === 'pending').length
  // Active = visible-to-buyers listings, derived so the count stays in sync when
  // the farmer suspends/resumes from the inline produce list below.
  const activeListings = listings.filter((l) => l.status === 'available').length

  // Overall rating across ALL of this farmer's harvests — a review-count-weighted
  // mean (a harvest with more reviews pulls proportionally harder) so it matches
  // the single number a buyer would infer from the whole catalogue. Only harvests
  // that actually carry reviews contribute; with none, we hide the badge rather
  // than show a misleading 0.0.
  const ratedListings = listings.filter((l) => (l.review_count ?? 0) > 0 && l.rating_avg != null)
  const totalReviews = ratedListings.reduce((sum, l) => sum + (l.review_count ?? 0), 0)
  const overallRating =
    totalReviews > 0
      ? ratedListings.reduce((sum, l) => sum + (l.rating_avg ?? 0) * (l.review_count ?? 0), 0) / totalReviews
      : null

  const profileComplete = isProfileComplete(farmer)
  const displayName = farmer!.name?.trim() || tx.welcome

  return (
    <main className="min-h-screen bg-gray-50 pb-16">
      {/* Header */}
      <div className="bg-green-900 px-4 pt-6 pb-10">
        <div className="flex justify-end mb-2">
          <LanguageToggle />
        </div>
        <div className="flex items-start justify-between">
          <div>
            {/* Overall rating across all harvests, sits above the dashboard title.
                Tapping it opens the public profile on its Reviews tab. */}
            {overallRating != null && (
              <Link
                href={`/farmer/${farmer!.slug}?tab=reviews`}
                className="flex items-center gap-1 mb-1 w-fit active:opacity-70"
                aria-label={L('View all reviews', 'అన్ని సమీక్షలు చూడండి')}
              >
                <span className="text-amber-400 text-sm leading-none">★</span>
                <span className="text-white text-sm font-bold leading-none">{overallRating.toFixed(1)}</span>
                <span className="text-green-400 text-[11px] leading-none underline">
                  ({totalReviews}{' '}
                  {totalReviews === 1 ? L('review', 'సమీక్ష') : L('reviews', 'సమీక్షలు')})
                </span>
              </Link>
            )}
            <p className="text-green-400 text-xs font-semibold mb-0.5 uppercase tracking-wide">
              {farmer?.account_type === 'aggregator'
                ? L('Aggregator Dashboard', 'సమీకరణదారు డాష్‌బోర్డ్')
                : tx.farmerDashboard}
            </p>
            <h1 className="text-white text-xl font-extrabold leading-tight">{displayName}</h1>
            <p className="text-green-300 text-sm mt-0.5">
              {profileComplete
                ? `${farmer!.village}, ${farmer!.district}`
                : tx.completeProfilePrompt}
            </p>
            <p className="text-green-500 text-xs mt-1">+91 {farmer!.phone}</p>
          </div>
          <div className="flex flex-col items-end gap-2 flex-shrink-0">
            {profileComplete ? (
              <Link
                href={`/farmer/${farmer!.slug}`}
                className="bg-white text-green-800 text-xs font-bold px-3 py-2 rounded-xl"
              >
                {tx.viewProfile} ↗
              </Link>
            ) : (
              <span className="bg-amber-400 text-amber-900 text-[10px] font-bold px-2 py-1 rounded-full">
                {tx.incomplete}
              </span>
            )}
            {/* Catalogue images of everything in stock, for WhatsApp. Links to
                the public page, so only once the profile is complete. */}
            {profileComplete && <ShareProduceButton farmer={farmer!} />}
            {/* Edit profile, Settings and Logout lived here too — duplicates of
                the bottom bar's Settings sheet (Account, Log out …). Removed
                2026-11-05 on the client's word: one place for all of it. */}
          </div>
        </div>
        <h2 className="text-white text-lg sm:text-xl font-extrabold leading-snug mt-4">
          {L('Your Harvest. Your Price. Your Consumer', 'మీ కోత. మీ ధర. మీ కొనుగోలుదారు')}
        </h2>
      </div>

      <div className="px-4 -mt-5 space-y-4">
        {/* An aggregator's farmer registry — a LINK, not the panel itself
            (client request 2026-08-14). It stopped being day-to-day work once
            the farmer moved from the harvest form to the produce form: they now
            answer it once per produce, not once per pick, so the registry is
            setup and does not deserve the top of the dashboard. */}
        {/* Aggregator plan status (Phase 4) — farmers are free and never see it. */}
        {farmer?.account_type === 'aggregator' && (
          <SubscriptionStatusCard
            onSellBulk={profileComplete ? () => {
              // "Sell your products" = the normal Add produce (client, 2026-11-06:
              // not bulk only — they pick Retail / Wholesale / Both in step 3).
              setFormSaleMode(null)
              setShowForm(true)
              setTimeout(() => document.getElementById('yff-produce-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
            } : undefined}
          />
        )}

        {farmer?.account_type === 'aggregator' && (
          <Link
            href="/aggregator/farmers"
            className="flex items-center gap-3 bg-white border border-gray-100 shadow-sm rounded-2xl p-4 active:bg-gray-50"
          >
            <span className="text-2xl flex-shrink-0">🤝</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-extrabold text-green-800">
                {L('Farmers you aggregate from', 'మీరు సేకరించే రైతులు')}
              </p>
              <p className="text-[11px] text-gray-500 leading-snug mt-0.5">
                {L(
                  'Add or edit the farmers you buy from. Each produce you list names one of them.',
                  'మీరు కొనుగోలు చేసే రైతులను జోడించండి లేదా సవరించండి. మీరు జాబితా చేసే ప్రతి ఉత్పత్తి వారిలో ఒకరిని పేర్కొంటుంది.',
                )}
              </p>
            </div>
            <span className="text-gray-300 text-xl flex-shrink-0">›</span>
          </Link>
        )}

        {/* Notification permission banner — shown only if browser supports it
            and the farmer hasn't decided yet. Permission must be requested via
            a user gesture so we can't auto-call it on mount. */}
        <NotificationPermissionBanner />

        {/* Complete profile banner */}
        {!profileComplete && (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex items-start gap-3">
            <span className="text-2xl flex-shrink-0">📝</span>
            <div className="flex-1 min-w-0">
              <h3 className="font-extrabold text-amber-900 text-base leading-tight">
                {tx.completeProfileTitle}
              </h3>
              <p className="text-amber-700 text-xs mt-0.5">
                {tx.completeProfileHelp}
              </p>
              <button
                onClick={() => setShowProfileEdit(true)}
                className="mt-3 bg-amber-600 text-white font-bold px-4 py-2.5 rounded-xl text-sm"
              >
                {tx.fillDetails}
              </button>
            </div>
          </div>
        )}

        {/* Pending orders need your response — slim, urgent, links to the
            Orders page pre-filtered to Pending. Only shown when there are any. */}
        {pendingCount > 0 && (
          <Link
            href="/farmer/dashboard/orders?status=pending"
            className="flex items-center justify-between gap-3 bg-orange-50 border-2 border-orange-300 rounded-2xl px-4 py-3 active:bg-orange-100"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-2xl flex-shrink-0">⚠️</span>
              <div className="min-w-0">
                <p className="font-extrabold text-orange-900 text-sm leading-tight">
                  {pendingCount} {pendingCount === 1
                    ? L('order needs your response', 'ఆర్డర్‌కు మీ స్పందన కావాలి')
                    : L('orders need your response', 'ఆర్డర్‌లకు మీ స్పందన కావాలి')}
                </p>
                <p className="text-[11px] text-orange-700 mt-0.5">{L('Tap to approve or decline', 'ఆమోదించడానికి/తిరస్కరించడానికి నొక్కండి')}</p>
              </div>
            </div>
            <span className="text-orange-700 font-bold text-lg flex-shrink-0">→</span>
          </Link>
        )}

        {/* Wholesale produce hidden for low stock — three ways to fix it. */}
        {farmer && (
          <WholesaleLowStockAlerts
            farmerId={farmer.id}
            refreshKey={lowStockKey}
            onAddStock={(id) => { setOpenListingId(id); setShowListings(true) }}
            onChanged={loadDashboard}
          />
        )}

        {/* Stat cards — fixed order per client spec: 1) Today's orders,
            2) Active listings, 3) Approved this week, 4) Revenue. Tiles deep-link
            into the relevant Orders view rather than separate dashboard sections. */}
        <div className="grid grid-cols-2 gap-3">
          {/* 1. Today's orders — placed/due today; opens Orders ?time=today */}
          <Link
            href="/farmer/dashboard/orders?time=today"
            className={`border rounded-2xl p-4 text-left active:opacity-80 ${
              todayCount > 0 ? 'border-orange-300 bg-orange-50' : 'border-gray-200 bg-gray-50'
            }`}
          >
            <div className={`text-3xl font-black ${todayCount > 0 ? 'text-orange-700' : 'text-gray-500'}`}>{todayCount}</div>
            <div className="text-sm font-semibold text-gray-800 mt-1 leading-tight">{L("Today's orders", 'నేటి ఆర్డర్లు')}</div>
            <div className="text-[11px] font-bold text-orange-700 mt-2 flex items-center gap-1">
              {L('View', 'చూడండి')} <span aria-hidden>→</span>
            </div>
          </Link>
          {/* 2. Active listings — opens the managed produce list */}
          <button
            onClick={() => setShowListings(true)}
            className="border-green-200 bg-green-50 border rounded-2xl p-4 text-left active:bg-green-100 relative"
          >
            <div className="text-3xl font-black text-green-800">{activeListings}</div>
            <div className="text-sm font-semibold text-gray-800 mt-1 leading-tight">{tx.activeListings}</div>
            <div className="text-[11px] font-bold text-green-700 mt-2 flex items-center gap-1">
              {tx.manage} <span aria-hidden>→</span>
            </div>
          </button>
          {/* 3. Approved this week — opens Orders filtered to approved, all time */}
          <Link
            href="/farmer/dashboard/orders?status=approved&time=all"
            className="border-green-200 bg-green-50 border rounded-2xl p-4 text-left active:bg-green-100"
          >
            <div className="text-3xl font-black text-green-800">{approvedCount}</div>
            <div className="text-sm font-semibold text-gray-800 mt-1 leading-tight">{tx.approvedThisWeek}</div>
            <div className="text-[11px] font-bold text-green-700 mt-2 flex items-center gap-1">
              {L('View all', 'అన్నీ చూడండి')} <span aria-hidden>→</span>
            </div>
          </Link>
          {/* 4. Revenue */}
          <div className="border-purple-200 bg-purple-50 border rounded-2xl p-4">
            <div className="text-3xl font-black text-purple-800">{totalRevenue > 0 ? `₹${totalRevenue}` : '—'}</div>
            <div className="text-sm font-semibold text-gray-800 mt-1 leading-tight">{tx.totalRevenue}</div>
          </div>
        </div>

        {/* Monthly earnings summary */}
        <EarningsCard
          revenue={monthlyRevenue}
          orderCount={monthlyOrderCount}
          weekly={weeklyEarnings}
        />

        {/* Orders hub — the full orders list (all statuses + filters) lives on
            its own page now, keeping the dashboard clean. */}
        <Link
          href="/farmer/dashboard/orders"
          className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between gap-3 active:bg-gray-50"
        >
          <div className="min-w-0">
            <h2 className="font-extrabold text-gray-900 text-base leading-tight">
              {tx.ordersTab}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {L('View, filter & manage all your orders', 'మీ అన్ని ఆర్డర్‌లను చూడండి & నిర్వహించండి')}
            </p>
          </div>
          <span className="text-green-700 font-bold text-sm whitespace-nowrap flex-shrink-0">
            {L('Open', 'తెరవండి')} →
          </span>
        </Link>

        {/* Buyer view — the switch across to the shop. A seller who can only
            ever see the seller side cannot buy from anyone else, and has no way
            to check how their own listing reads to a buyer. */}
        <BuyerViewSwitch slug={farmer!.slug} />

        {/* Individual crop requests raised by consumers in this farmer's area */}
        <div className="bg-amber-50 rounded-2xl border-2 border-amber-200 p-4">
            <h2 className="font-extrabold text-gray-900 text-base leading-tight flex items-center gap-2">
              <span>📣</span>
              {L('Crop requests near you', 'మీ ప్రాంతంలో పంట అభ్యర్థనలు')}
              {demandRequests.length > 0 && (
                <span className="ml-auto text-xs font-bold text-amber-800 bg-amber-200 rounded-full px-2 py-0.5">
                  {demandRequests.length}
                </span>
              )}
            </h2>
            <p className="text-xs text-gray-600 mt-0.5 mb-3">
              {L('Buyers asked for these. Call them if you can supply.',
                 'కొనుగోలుదారులు వీటిని అడిగారు. మీరు సరఫరా చేయగలిగితే కాల్ చేయండి.')}
            </p>

            {demandRequests.length === 0 && (
              <p className="text-center text-gray-500 text-sm py-4">
                {L('No crop requests in your area yet.',
                   'మీ ప్రాంతంలో ఇంకా పంట అభ్యర్థనలు లేవు.')}
              </p>
            )}

            <div className="space-y-2">
              {demandRequests.map((r) => (
                <div key={r.id} className="bg-white rounded-xl border border-amber-100 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 text-sm truncate">
                        {r.crop_name}
                        {r.quantity_kg != null && (
                          <span className="font-normal text-gray-600"> — {r.quantity_kg} kg</span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {r.requester_name || L('Buyer', 'కొనుగోలుదారు')}
                        {r.delivery_location && ` · ${r.delivery_location}`}
                      </p>
                      {r.needed_by_date && (
                        <p className="text-xs text-amber-800 mt-0.5">
                          {L('Needed by', 'కావలసిన తేదీ')} {r.needed_by_date}
                        </p>
                      )}
                    </div>
                    {r.requester_phone && (
                      <div className="flex gap-1.5 flex-shrink-0">
                        <a
                          href={`tel:${r.requester_phone}`}
                          className="bg-green-700 text-white rounded-lg px-3 py-2 text-xs font-bold"
                        >
                          {L('Call', 'కాల్')}
                        </a>
                        <a
                          href={`https://wa.me/91${r.requester_phone.replace(/\D/g, '').slice(-10)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-white border border-green-700 text-green-700 rounded-lg px-3 py-2 text-xs font-bold"
                        >
                          WhatsApp
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
        </div>

        {/* Demand vs supply chart for the area */}
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <h2 className="font-extrabold text-gray-900 text-base leading-tight">
            {tx.demandVsSupply}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5 mb-4">
            {tx.demandVsSupplyHelp}
          </p>

          {supplyDemand.length === 0 ? (
            <div className="text-center py-6">
              <p className="text-gray-400 text-sm">{tx.noDemandSignals}</p>
              <p className="text-gray-400 text-xs mt-1">{tx.shareProfileLink}</p>
            </div>
          ) : (
            <DemandSupplyChart
              crops={supplyDemand}
              demandLabel={tx.demand}
              supplyLabel={tx.supply}
            />
          )}
        </div>

        {/* Add listing button */}
        {profileComplete ? (
          !showForm && (
            <button
              onClick={() => { setFormSaleMode(null); setShowForm(true) }}
              className="w-full bg-white border-2 border-green-700 text-green-700 font-bold py-4 rounded-2xl text-base flex items-center justify-center gap-2 active:bg-green-50"
            >
              <span className="text-xl leading-none">+</span>
              {tx.addNewProduce}
            </button>
          )
        ) : (
          <div className="w-full bg-gray-100 text-gray-500 font-semibold py-4 rounded-2xl text-sm text-center">
            {tx.completeBeforeAdd}
          </div>
        )}

        {/* Quick edit (2026-12-10): price + stock of every produce at once. */}
        {profileComplete && !showForm && (
          <Link
            href="/farmer/dashboard/quick-edit"
            className="w-full bg-white border border-gray-200 text-green-800 font-bold py-3 rounded-2xl text-sm flex items-center justify-center gap-2 active:bg-gray-50"
          >
            ✏️ {L('Quick edit price & stock', 'ధర & స్టాక్ త్వరిత సవరణ')}
          </Link>
        )}

        {/* Listing form */}
        {showForm && profileComplete && (
          <div id="yff-produce-form" className="scroll-mt-20">
          <ProduceListingForm
            initialSaleMode={formSaleMode}
            farmerId={farmer!.id}
            farmerSlug={farmer!.slug}
            farmerRegion={farmer!.region_slug}
            farmerName={farmer!.name}
            farmerVillage={farmer!.village}
            defaultMethod={farmer!.method}
            farmerSoilPh={farmer!.soil_ph ?? null}
            onClose={() => setShowForm(false)}
            onPublished={() => { setShowForm(false); loadDashboard() }}
          />
          </div>
        )}

        {/* Farm photos */}
        {farmer && <FarmPhotosSection farmerId={farmer.id} />}
      </div>

      {/* Manage listings modal */}
      {showListings && farmer && (
        <ManageListingsModal
          farmerId={farmer.id}
          farmerSlug={farmer.slug}
          farmerRegion={farmer.region_slug}
          farmerName={farmer.name}
          farmerVillage={farmer.village}
          defaultMethod={farmer.method ?? 'natural'}
          farmerSoilPh={farmer.soil_ph ?? null}
          initialEditId={openListingId}
          onClose={() => { setShowListings(false); setOpenListingId(null); setLowStockKey((k) => k + 1) }}
          onChanged={() => { loadDashboard(); setLowStockKey((k) => k + 1) }}
        />
      )}

      {/* Edit profile modal */}
      {showProfileEdit && farmer && (
        <ProfileEditModal
          farmer={farmer}
          onClose={() => {
            // If profile still incomplete, don't allow close (keep banner as fallback)
            if (isProfileComplete(farmer)) setShowProfileEdit(false)
            else setShowProfileEdit(false) // allow dismiss; banner still shown
          }}
          onSaved={(updated) => {
            setFarmer(updated)
            setShowProfileEdit(false)
          }}
        />
      )}

      {/* Settings — a bottom sheet, the dashboard's modal pattern. Farmers and
          aggregators both land here; "Farmer" as a default covers both, since
          /farmer/dashboard forwards an aggregator on its own. */}
      {showSettings && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSettings(false)}
        >
          <div
            role="dialog"
            aria-label={L('Settings', 'సెట్టింగ్‌లు')}
            className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-5 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-extrabold text-gray-900 text-lg">⚙️ {L('Settings', 'సెట్టింగ్‌లు')}</h2>
              <button
                onClick={() => setShowSettings(false)}
                aria-label={L('Close', 'మూసివేయి')}
                className="text-gray-400 text-2xl leading-none px-1"
              >
                ×
              </button>
            </div>
            {/* Same order as the consumer Settings page — account links, the default
                dashboard, log out, then Switch role — so a seller can get across
                from here too, not only from the Buyer view card further down. */}
            {/* Account first: the bottom bar's Settings tab is the way to the
                profile now, so it leads the sheet. */}
            <button
              onClick={() => { setShowSettings(false); setShowProfileEdit(true) }}
              className="w-full flex items-center gap-3 bg-green-50 active:bg-green-100 rounded-2xl px-3 py-3 mb-2 text-left"
            >
              <span className="w-10 h-10 rounded-full bg-green-700 text-white flex items-center justify-center text-lg flex-shrink-0" aria-hidden>👤</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-extrabold text-gray-900">{L('Account', 'ఖాతా')}</span>
                <span className="block text-[11px] text-gray-500 truncate">
                  {farmer?.name ?? ''}{farmer?.phone ? ` · +91 ${farmer.phone}` : ''} — {L('edit profile', 'ప్రొఫైల్ మార్చండి')}
                </span>
              </span>
              <span className="text-gray-400 text-xl leading-none">›</span>
            </button>
            <Link
              href="/farmer/complaints"
              className="block py-2.5 text-sm text-gray-800 active:bg-gray-100"
            >
              {L('🛟 My complaints', 'నా ఫిర్యాదులు')}
            </Link>
            <div className="py-2.5 border-t border-gray-100">
              <DefaultDashboardSetting />
            </div>
            <button
              onClick={() => { setShowSettings(false); void handleLogout() }}
              className="block w-full text-left py-2.5 text-sm text-red-600 active:bg-red-50 font-semibold border-t border-gray-100"
            >
              {L('↪ Log out', 'లాగౌట్')}
            </button>
            <div className="border-t border-gray-100">
              <SellerSwitchRole current={farmer?.account_type === 'aggregator' ? 'aggregator' : 'farmer'} />
            </div>
            {/* Google Play: privacy policy and account deletion reachable in-app. */}
            <div className="border-t border-gray-100 pt-1 flex items-center justify-between">
              <Link href="/privacy" className="py-2.5 text-xs text-gray-600 underline">
                {L('🔒 Privacy policy', 'గోప్యతా విధానం')}
              </Link>
              <Link href="/delete-account?as=seller" className="py-2.5 text-xs text-red-600 underline">
                {L('Delete my account', 'నా ఖాతా తొలగించండి')}
              </Link>
            </div>
          </div>
        </div>
      )}

    </main>
  )
}

/* ─── Notification permission banner ───────────────────────── */
function NotificationPermissionBanner() {
  const { L } = useLang()
  const [perm, setPerm] = useState<'unsupported' | 'default' | 'granted' | 'denied'>('unsupported')
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPerm('unsupported')
      return
    }
    setPerm(Notification.permission as 'default' | 'granted' | 'denied')
    setDismissed(localStorage.getItem('yff_notif_banner_dismissed') === '1')
  }, [])

  const handleEnable = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    const result = await Notification.requestPermission()
    setPerm(result)
    if (result === 'granted') {
      try { new Notification('YourFamilyFarmer', { body: L('You will be alerted on every new order.', 'ప్రతి కొత్త ఆర్డర్‌కు మీకు తెలియజేస్తాం.') }) } catch {}
    }
  }

  const handleDismiss = () => {
    localStorage.setItem('yff_notif_banner_dismissed', '1')
    setDismissed(true)
  }

  if (perm === 'unsupported' || perm === 'granted') return null
  if (dismissed) return null

  if (perm === 'denied') {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 flex items-start gap-3">
        <span className="text-xl flex-shrink-0">🔕</span>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-amber-900 leading-snug">
            {L('Notifications blocked', 'నోటిఫికేషన్‌లు బ్లాక్')}
          </p>
          <p className="text-[11px] text-amber-700 mt-0.5 leading-snug">
            Enable notifications in your browser settings to get alerted on new orders.
          </p>
        </div>
        <button onClick={handleDismiss} className="text-amber-700 text-xl leading-none px-1">×</button>
      </div>
    )
  }

  return (
    <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 flex items-start gap-3">
      <span className="text-xl flex-shrink-0">🔔</span>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-blue-900 leading-snug">
          {L('Get notified instantly', 'తక్షణ నోటిఫికేషన్')}
        </p>
        <p className="text-[11px] text-blue-700 mt-0.5 leading-snug">
          Allow notifications to be alerted the moment a buyer places an order.
        </p>
        <div className="flex gap-2 mt-2">
          <button
            onClick={handleEnable}
            className="bg-blue-600 text-white font-bold px-3 py-1.5 rounded-lg text-xs active:bg-blue-700"
          >
            {L('Enable', 'ఆన్ చేయండి')}
          </button>
          <button
            onClick={handleDismiss}
            className="border border-blue-300 text-blue-700 font-semibold px-3 py-1.5 rounded-lg text-xs"
          >
            {L('Not now', 'ఇప్పుడు కాదు')}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─── Profile edit modal ─────────────────────────────────── */
function ProfileEditModal({
  farmer,
  onClose,
  onSaved,
}: {
  farmer: Farmer
  onClose: () => void
  onSaved: (updated: Farmer) => void
}) {
  const { tx, L } = useLang()
  // Phone Back closes this sheet, not the dashboard (2026-11-05).
  useBackToClose(true, onClose)
  const [name, setName] = useState(farmer.name ?? '')
  const [village, setVillage] = useState(farmer.village ?? '')
  const [district, setDistrict] = useState(farmer.district ?? '')
  const [method, setMethod] = useState(farmer.method ?? 'natural')
  const [sinceYear, setSinceYear] = useState(
    farmer.farming_since_year ? String(farmer.farming_since_year) : '',
  )
  const initialLocations = Array.isArray(farmer.pickup_locations) ? farmer.pickup_locations : []
  const [pickupLocations, setPickupLocations] = useState<string[]>(initialLocations)
  const [newPickup, setNewPickup] = useState('')
  // Contact number per pickup point — the buyer calls THIS, not the farmer's
  // own number, because the point is usually a shop or a landmark.
  const [pickupPhones, setPickupPhones] = useState<PickupPhones>(
    normalizePickupPhones(farmer.pickup_location_phones, initialLocations),
  )
  const [farmAddress, setFarmAddress] = useState(farmer.farm_address ?? '')
  // Social channels the farmer already runs. Stored on `farmers`; see
  // scripts/farmer-social-links-migration.sql.
  const [facebookUrl, setFacebookUrl]   = useState(farmer.facebook_url ?? '')
  const [instagramUrl, setInstagramUrl] = useState(farmer.instagram_url ?? '')
  const [youtubeUrl, setYoutubeUrl]     = useState(farmer.youtube_url ?? '')
  // Any other links (WhatsApp group, Telegram, website…). The key is absent
  // until scripts/farmer-other-links-migration.sql runs; then the "+ Add another
  // link" button stays hidden instead of failing on save.
  const hasOtherLinks = 'other_links' in farmer
  const [otherLinks, setOtherLinks] = useState<OtherLink[]>(farmer.other_links ?? [])
  const setOtherLink = (i: number, change: Partial<OtherLink>) =>
    setOtherLinks((rows) => rows.map((r, j) => (j === i ? { ...r, ...change } : r)))

  // Farm & soil details (also editable by moderators) — surfaced here so farmers
  // can fill their own WhatsApp, farm size, soil health and story from the dashboard.
  const [whatsapp, setWhatsapp] = useState(farmer.phone ?? '')
  const [farmSize, setFarmSize] = useState(farmer.farm_size_acres ? String(farmer.farm_size_acres) : '')
  const [soilCarbon, setSoilCarbon] = useState(farmer.soil_organic_carbon ? String(farmer.soil_organic_carbon) : '')
  const [soilPh, setSoilPh] = useState(farmer.soil_ph ? String(farmer.soil_ph) : '')
  const [waterSource, setWaterSource] = useState(farmer.water_source ?? '')
  const [storyQuote, setStoryQuote] = useState(farmer.story_quote ?? '')

  // Pickup schedule — keyed by location. Each location has its own one-or-more
  // windows (days + time range), so a farmer can offer e.g. weekday mornings at
  // one pickup point and weekend evenings at another.
  const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  const [schedule, setSchedule] = useState<PickupSchedule>(
    () => normalizePickupSchedule(farmer.pickup_slots, initialLocations),
  )

  // Cover photo
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [coverPreview, setCoverPreview] = useState('')
  const [existingCoverUrl, setExistingCoverUrl] = useState(farmer.cover_photo_url ?? '')

  // Avatar photo
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState('')
  const [existingAvatarUrl, setExistingAvatarUrl] = useState(farmer.photo_url ?? '')

  // Pesticide cert
  const [certFile, setCertFile] = useState<File | null>(null)
  const [certPreview, setCertPreview] = useState('')
  const [existingCertUrl, setExistingCertUrl] = useState(farmer.pesticide_cert_url ?? '')

  // Aggregator-only fields. Step 2 of registration: signup collects only
  // organisation, contact person, phone and password, so the rest is completed
  // here rather than on one long form over 4G.
  const isAggregator = farmer.account_type === 'aggregator'
  const [contactPerson, setContactPerson] = useState(farmer.contact_person ?? '')
  const [howWeAggregate, setHowWeAggregate] = useState(farmer.how_we_aggregate ?? '')
  const [bizCertFile, setBizCertFile] = useState<File | null>(null)
  const [bizCertPreview, setBizCertPreview] = useState('')
  const [existingBizCertUrl, setExistingBizCertUrl] = useState(farmer.business_cert_url ?? '')
  const [orgCertFile, setOrgCertFile] = useState<File | null>(null)
  const [orgCertPreview, setOrgCertPreview] = useState('')
  const [existingOrgCertUrl, setExistingOrgCertUrl] = useState(farmer.organic_certificate_url ?? '')


  // Cash on Delivery acceptance — default off

  // Change password
  const [showPwSection, setShowPwSection] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword]     = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwLoading, setPwLoading]         = useState(false)
  const [pwError, setPwError]             = useState('')
  const [pwSuccess, setPwSuccess]         = useState(false)

  // Farm GPS location
  const [farmerLat, setFarmerLat] = useState<number | null>(farmer.lat ?? null)
  const [farmerLng, setFarmerLng] = useState<number | null>(farmer.lng ?? null)
  const [farmerLocationName, setFarmerLocationName] = useState(farmer.location_name ?? '')
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleFarmerGPS = () => {
    if (!navigator.geolocation) {
      setLocError('Geolocation not supported on this device.')
      return
    }
    setLocating(true)
    setLocError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        setFarmerLat(latitude)
        setFarmerLng(longitude)
        // Use village name as display name since we have it
        setFarmerLocationName(farmer.village || 'Farm')
        setLocating(false)
      },
      (err) => {
        setLocError(
          err.code === 1
            ? L('Location permission denied', 'లొకేషన్ అనుమతి లేదు. Please allow location in browser settings.')
            : L('Could not get location. Please try again.', 'మళ్ళీ ప్రయత్నించండి.')
        )
        setLocating(false)
      },
      { timeout: 15000, enableHighAccuracy: true },
    )
  }

  const handlePickFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setFile: (f: File | null) => void,
    setPreview: (s: string) => void,
    currentPreview: string,
  ) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) { setError(tx.pickImageFile); return }
    if (file.size > 8 * 1024 * 1024) { setError(tx.imageTooLarge); return }
    setError('')
    if (currentPreview) URL.revokeObjectURL(currentPreview)
    const compressed = await compressImage(file)
    setFile(compressed)
    setPreview(URL.createObjectURL(compressed))
  }

  // Through a one-time signed link to the seller's own folder (security fix):
  // the public key can no longer upload to, or overwrite, farm photos.
  const uploadProfileImage = async (file: File, pathSuffix: string): Promise<{ url: string | null; err: string | null }> =>
    uploadFarmImage(file, pathSuffix === 'cover' ? 'cover' : pathSuffix === 'avatar' ? 'profile' : 'certificate')

  const addPickup = () => {
    const v = newPickup.trim()
    if (!v) return
    if (pickupLocations.includes(v)) { setNewPickup(''); return }
    setPickupLocations((prev) => [...prev, v])
    // Start the new location with one blank timing so the editor is ready.
    setSchedule((prev) => ({ ...prev, [v]: [emptyPickupSlot()] }))
    setNewPickup('')
  }
  const removePickup = (loc: string) => {
    setPickupLocations((prev) => prev.filter((l) => l !== loc))
    setSchedule((prev) => {
      const next = { ...prev }
      delete next[loc]
      return next
    })
    setPickupPhones((prev) => {
      const next = { ...prev }
      delete next[loc]
      return next
    })
  }

  // Per-location timing editors. Each operates on schedule[loc].
  const addTiming = (loc: string) =>
    setSchedule((prev) => ({ ...prev, [loc]: [...(prev[loc] ?? []), emptyPickupSlot()] }))
  const removeTiming = (loc: string, idx: number) =>
    setSchedule((prev) => ({ ...prev, [loc]: (prev[loc] ?? []).filter((_, i) => i !== idx) }))
  const toggleTimingDay = (loc: string, idx: number, day: string) =>
    setSchedule((prev) => ({
      ...prev,
      [loc]: (prev[loc] ?? []).map((s, i) =>
        i === idx
          ? { ...s, days: s.days.includes(day) ? s.days.filter((d) => d !== day) : [...s.days, day] }
          : s,
      ),
    }))
  const setTimingTime = (loc: string, idx: number, key: 'time_from' | 'time_to', val: string) =>
    setSchedule((prev) => ({
      ...prev,
      [loc]: (prev[loc] ?? []).map((s, i) => (i === idx ? { ...s, [key]: val } : s)),
    }))

  const handleSave = async () => {
    if (!name.trim()) { setError(tx.nameRequired); return }
    if (!village.trim()) { setError(tx.villageRequired); return }
    // Pickup location + timing is mandatory: a buyer choosing self-pickup must
    // always know WHERE and WHEN to collect, so every farmer needs at least one
    // pickup point and a timing window for each.
    if (pickupLocations.length === 0) {
      setError(L('Add at least one pickup location so buyers know where to collect their order.', 'కొనుగోలుదారులు ఆర్డర్ ఎక్కడ తీసుకోవాలో తెలియడానికి కనీసం ఒక పికప్ స్థలాన్ని జోడించండి.'))
      return
    }
    const cleanSlots = normalizePickupSchedule(schedule, pickupLocations)
    const missingTiming = pickupLocations.filter((loc) => !(cleanSlots[loc]?.length))
    if (missingTiming.length > 0) {
      setError(L(`Add pickup timings for: ${missingTiming.join(', ')}`, `వీటికి పికప్ సమయాలను జోడించండి: ${missingTiming.join(', ')}`))
      return
    }
    // The number is optional, but a half-typed one is worse than none — the
    // buyer would dial a dead number when they are already at the point.
    const badPhone = pickupLocations.filter((loc) => {
      const d = (pickupPhones[loc] ?? '').replace(/\D/g, '')
      return d.length > 0 && d.length < 10
    })
    if (badPhone.length > 0) {
      setError(L(`Enter a full 10-digit contact number for: ${badPhone.join(', ')}`, `వీటికి పూర్తి 10 అంకెల నంబర్ ఇవ్వండి: ${badPhone.join(', ')}`))
      return
    }
    setLoading(true)
    setError('')

    // The page link stays the same for good (QR codes, shared links). Only one
    // that still has the phone number in it is replaced; the old one redirects.
    const newSlug = slugHasPhone(farmer.slug) ? newFarmerSlug(name) : farmer.slug

    // Upload photos in parallel
    const [coverRes, avatarRes, certRes, bizCertRes, orgCertRes] = await Promise.all([
      coverFile ? uploadProfileImage(coverFile, 'cover') : Promise.resolve({ url: null, err: null }),
      avatarFile ? uploadProfileImage(avatarFile, 'avatar') : Promise.resolve({ url: null, err: null }),
      certFile  ? uploadProfileImage(certFile,  'pesticide-cert') : Promise.resolve({ url: null, err: null }),
      bizCertFile ? uploadProfileImage(bizCertFile, 'business-cert') : Promise.resolve({ url: null, err: null }),
      orgCertFile ? uploadProfileImage(orgCertFile, 'organic-cert') : Promise.resolve({ url: null, err: null }),
    ])
    const uploadErr = coverRes.err ?? avatarRes.err ?? certRes.err ?? bizCertRes.err ?? orgCertRes.err
    if (uploadErr) { setError(uploadErr); setLoading(false); return }

    const payload: Record<string, unknown> = {
      name:             name.trim(),
      village:          village.trim(),
      district:         district.trim(),
      method,
      slug:             newSlug,
      pickup_locations: pickupLocations,
      farm_address:     farmAddress.trim() || null,
      cover_photo_url:  (coverRes.url ?? existingCoverUrl) || null,
      photo_url:        (avatarRes.url ?? existingAvatarUrl) || null,
      pesticide_cert_url: (certRes.url ?? existingCertUrl) || null,
      // Aggregator-only. Spread so an ordinary farmer's payload is byte-for-byte
      // what it was before this feature existed.
      ...(isAggregator ? {
        contact_person:          contactPerson.trim() || null,
        how_we_aggregate:        howWeAggregate.trim() || null,
        business_cert_url:       (bizCertRes.url ?? existingBizCertUrl) || null,
        organic_certificate_url: (orgCertRes.url ?? existingOrgCertUrl) || null,
      } : {}),
      pickup_slots: (() => {
        const clean = normalizePickupSchedule(schedule, pickupLocations)
        return Object.keys(clean).length > 0 ? clean : null
      })(),
      // Scoped to the locations that still exist, so a number can't linger for
      // a point the farmer just deleted.
      pickup_location_phones: normalizePickupPhones(pickupPhones, pickupLocations),
      lat: farmerLat,
      lng: farmerLng,
      location_name: farmerLat ? (farmerLocationName || name.trim()) : null,
      phone:               whatsapp.trim() || farmer.phone,
      farm_size_acres:     farmSize ? Number(farmSize) : null,
      soil_organic_carbon: soilCarbon ? Number(soilCarbon) : null,
      water_source:        waterSource.trim() || null,
      story_quote:         storyQuote.trim() || null,
    }
    if (sinceYear) payload.farming_since_year = Number(sinceYear)

    // Saved through the server, pinned to the logged-in seller (security fix,
    // 2026-11-04): the public key can no longer write any farmer's profile.
    const saveProfile = async (patch: Record<string, unknown>) => {
      const r = await farmerFetch('/api/farmer/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => null)
      const j = r ? await r.json().catch(() => null) : null
      return { ok: !!r?.ok, data: (j?.farmer ?? null) as Farmer | null, error: (j?.error as string | undefined) ?? null }
    }
    const saved = await saveProfile(payload)
    const data = saved.data
    if (!saved.ok || !data) {
      setLoading(false)
      setError(saved.error ?? tx.couldNotSave)
      return
    }

    // Soil pH is best-effort: the soil_ph column may not exist until
    // scripts/farmer-soil-ph-migration.sql is applied, so a missing column must
    // never block the rest of the profile save.
    const phValue = soilPh ? Number(soilPh) : null
    if (soilPh) {
      await saveProfile({ soil_ph: phValue })
    }

    // Social links are best-effort for the same reason: their columns don't
    // exist until scripts/farmer-social-links-migration.sql runs, and a farmer
    // must still be able to save their name and pickup points before then.
    const socialPatch = {
      facebook_url:  normalizeUrl(facebookUrl),
      instagram_url: normalizeUrl(instagramUrl),
      youtube_url:   normalizeUrl(youtubeUrl),
    }
    await saveProfile(socialPatch)
    // Extra links, best-effort for the same reason (their column has its own migration).
    const otherLinksPatch = hasOtherLinks ? { other_links: cleanOtherLinks(otherLinks) } : {}
    if (hasOtherLinks) await saveProfile(otherLinksPatch)

    setLoading(false)
    localStorage.setItem('yff_farmer_slug', data.slug)
    onSaved({ ...(data as Farmer), soil_ph: phValue, ...socialPatch, ...otherLinksPatch })
  }

  const handleChangePassword = async () => {
    if (!currentPassword) { setPwError(L('Current password is required', 'ప్రస్తుత పాస్‌వర్డ్ అవసరం')); return }
    if (newPassword.length < 6) { setPwError(L('Minimum 6 characters', 'కనీసం 6 అక్షరాలు')); return }
    if (newPassword !== confirmPassword) { setPwError(L('Passwords do not match', 'పాస్‌వర్డ్‌లు సరిపోలలేదు')); return }
    setPwLoading(true)
    setPwError('')
    let res: Response
    try {
      res = await farmerFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
    } catch (e) {
      if (isFarmerSessionExpired(e)) return
      setPwLoading(false)
      setPwError('Network error. Please try again.')
      return
    }
    const json = await res.json().catch(() => ({}))
    setPwLoading(false)
    if (!res.ok) { setPwError(json.error ?? L('Could not update password.', 'పాస్‌వర్డ్ మార్చలేకపోయాం.')); return }
    setPwSuccess(true)
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setTimeout(() => { setPwSuccess(false); setShowPwSection(false) }, 2000)
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 bg-white flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <div>
            <h3 className="font-extrabold text-gray-900 text-base">
              {isAggregator ? L('Your aggregator profile', 'మీ సమీకరణదారు ప్రొఫైల్') : tx.profileModalTitle}
            </h3>
            <p className="text-xs text-gray-500">{tx.profileModalSubtitle}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 text-3xl leading-none p-1">×</button>
        </div>

        <div className="p-4 space-y-4">
          {/* ── Section 1: Farm Profile ── */}
          <div className="pt-1 border-t-2 border-green-100 first:border-t-0">
            <h4 className="text-sm font-extrabold text-green-800">
              {isAggregator ? L('Organisation Profile', 'సంస్థ వివరాలు') : L('Farm Profile', 'పొలం వివరాలు')}
            </h4>
            <p className="text-[11px] text-gray-500">{L('Name, photo, certifications', 'పేరు, ఫోటో, ధృవపత్రాలు')}</p>
          </div>

          <Field
            label={isAggregator ? L('Organisation name *', 'సంస్థ పేరు *') : tx.yourNameLabel}
            placeholder={isAggregator ? 'Go Grameen' : 'Ramu Reddy'}
            value={name}
            onChange={setName}
          />
          <Field
            label={tx.villageLabel}
            placeholder={L('Tadepalligudem', 'తాడేపల్లిగూడెం')}
            value={village}
            onChange={setVillage}
          />
          <Field
            label={tx.districtLabel}
            placeholder={L('West Godavari', 'పశ్చిమ గోదావరి')}
            value={district}
            onChange={setDistrict}
          />

          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {tx.farmingMethodLabel}
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
            >
              <option value="natural">{tx.methodNatural}</option>
              <option value="organic">{tx.methodOrganic}</option>
              <option value="low_chemical">{tx.methodLowChemical}</option>
              <option value="chemical">{tx.methodChemical}</option>
            </select>
          </div>

          <Field
            label={isAggregator ? L('Operating since (year)', 'ఎప్పటి నుండి (సంవత్సరం)') : tx.farmingSinceLabel}
            placeholder="e.g. 2005"
            value={sinceYear}
            onChange={setSinceYear}
            type="number"
          />

          {/* Farm & soil details — shown on the public profile (Story & Quality
              tabs). Previously only moderators could fill these. */}
          <Field
            label={L('WhatsApp number', 'వాట్సాప్ నంబర్')}
            placeholder="e.g. 9876543210"
            value={whatsapp}
            onChange={setWhatsapp}
            type="tel"
          />
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={L('Farm size (acres)', 'పొలం పరిమాణం')}
              placeholder="e.g. 2.5"
              value={farmSize}
              onChange={setFarmSize}
              type="number"
            />
            <Field
              label={L('Soil organic carbon (%)', 'నేల సేంద్రియ కార్బన్')}
              placeholder="e.g. 0.85"
              value={soilCarbon}
              onChange={setSoilCarbon}
              type="number"
            />
          </div>
          <Field
            label={L('Soil pH', 'నేల pH')}
            placeholder="e.g. 6.8"
            value={soilPh}
            onChange={setSoilPh}
            type="number"
          />
          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {L('Water source', 'నీటి వనరు')}
            </label>
            <select
              value={waterSource}
              onChange={(e) => setWaterSource(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
            >
              <option value="">{L('Select a water source…', 'నీటి వనరును ఎంచుకోండి…')}</option>
              <option value="Borewell">{L('Borewell', 'బోర్‌వెల్')}</option>
              <option value="Open well">{L('Open well', 'బావి')}</option>
              <option value="Rain-fed">{L('Rain-fed', 'వర్షాధారం')}</option>
              <option value="Canal">{L('Canal', 'కాలువ')}</option>
              <option value="River">{L('River', 'నది')}</option>
              <option value="Pond / Tank">{L('Pond / Tank', 'చెరువు')}</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {L('How we grow', 'మేము ఎలా పండిస్తాము')}
            </label>
            <textarea
              value={storyQuote}
              onChange={(e) => setStoryQuote(e.target.value)}
              rows={3}
              placeholder={L('A line about your farm and how you grow…', 'మీ పొలం గురించి ఒక మాట…')}
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
            />
          </div>

          {/* Farm GPS location */}
          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {L('Farm location', 'పొలం లొకేషన్')}
            </label>
            <p className="text-[11px] text-gray-500 mb-2 leading-snug">
              {L('Set your farm location so nearby buyers discover your harvests first.', 'దగ్గరలో ఉన్న కొనుగోలుదారులు మీ కోతలను ముందుగా కనుగొంటారు.')}
            </p>
            {farmerLat && farmerLng ? (
              <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-xl px-4 py-3">
                <span className="text-sm font-semibold text-green-800">
                  ✓ 📍 {farmerLocationName || 'Location set'}
                </span>
                <button
                  type="button"
                  onClick={() => { setFarmerLat(null); setFarmerLng(null); setFarmerLocationName('') }}
                  className="text-xs text-green-700 underline font-semibold"
                >
                  {L('Change', 'మార్చు')}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleFarmerGPS}
                  disabled={locating}
                  className="w-full flex items-center justify-center gap-2 bg-green-700 text-white font-bold py-3.5 rounded-xl text-sm active:bg-green-800 disabled:opacity-50"
                >
                  {locating ? (
                    <>
                      <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                      {L('Getting location...', 'లొకేషన్ తెస్తోంది')}
                    </>
                  ) : (
                    <>{L('📍 Use GPS (most accurate)', 'GPS వాడండి')}</>
                  )}
                </button>
                <div className="flex items-center gap-2">
                  <div className="flex-1 border-t border-gray-200" />
                  <span className="text-[10px] text-gray-400 font-semibold">{L('OR', 'లేదా')}</span>
                  <div className="flex-1 border-t border-gray-200" />
                </div>
                <LocationSearch
                  placeholder={L('Search farm location', 'పొలం లొకేషన్ వెతకండి')}
                  onSelect={(lat, lng, name) => {
                    setFarmerLat(lat)
                    setFarmerLng(lng)
                    setFarmerLocationName(name)
                  }}
                />
              </div>
            )}
            {locError && (
              <p className="text-xs text-red-600 bg-red-50 rounded-xl px-3 py-2 mt-2">{locError}</p>
            )}
          </div>

          {/* Farm cover photo */}
          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {tx.coverPhotoLabel}
            </label>
            <p className="text-[11px] text-gray-500 mb-2">{tx.coverPhotoHelp}</p>
            <ProfilePhotoUpload
              preview={coverPreview}
              existingUrl={existingCoverUrl}
              onPick={(e) => handlePickFile(e, setCoverFile, setCoverPreview, coverPreview)}
              onClear={() => { if (coverPreview) URL.revokeObjectURL(coverPreview); setCoverFile(null); setCoverPreview(''); setExistingCoverUrl('') }}
              takeLabel={tx.takePhoto}
              galleryLabel={tx.fromGallery}
              aspectClass="aspect-[3/1]"
            />
          </div>

          {/* Farmer avatar */}
          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {tx.avatarLabel}
            </label>
            <p className="text-[11px] text-gray-500 mb-2">{tx.avatarHelp}</p>
            <ProfilePhotoUpload
              preview={avatarPreview}
              existingUrl={existingAvatarUrl}
              onPick={(e) => handlePickFile(e, setAvatarFile, setAvatarPreview, avatarPreview)}
              onClear={() => { if (avatarPreview) URL.revokeObjectURL(avatarPreview); setAvatarFile(null); setAvatarPreview(''); setExistingAvatarUrl('') }}
              takeLabel={tx.takePhoto}
              galleryLabel={tx.fromGallery}
              aspectClass="aspect-square max-w-[120px]"
            />
          </div>

          {/* Pesticide cert */}
          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {tx.pesticideCertLabel}
            </label>
            <p className="text-[11px] text-gray-500 mb-2">{tx.pesticideCertHelp}</p>
            {existingCertUrl && !certPreview ? (
              <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl p-3">
                <span className="text-green-700 font-semibold text-sm">{tx.certUploaded}</span>
                <a href={existingCertUrl} target="_blank" rel="noopener noreferrer"
                  className="text-xs text-green-700 underline font-semibold ml-auto">{tx.viewCertificate}</a>
                <button type="button" onClick={() => setExistingCertUrl('')}
                  className="text-xs text-red-500 underline">{tx.removeCert}</button>
              </div>
            ) : (
              <ProfilePhotoUpload
                preview={certPreview}
                existingUrl=""
                onPick={(e) => handlePickFile(e, setCertFile, setCertPreview, certPreview)}
                onClear={() => { if (certPreview) URL.revokeObjectURL(certPreview); setCertFile(null); setCertPreview('') }}
                takeLabel={tx.takePhoto}
                galleryLabel={tx.uploadCert}
                aspectClass="aspect-[4/3]"
              />
            )}
          </div>

          {/* ── Aggregator details ──
              Step 2 of aggregator registration. Hidden entirely for farmers, so
              their profile editor is unchanged. */}
          {isAggregator && (
            <>
              <div className="pt-3 border-t-2 border-green-100">
                <h4 className="text-sm font-extrabold text-green-800">
                  {L('Aggregator details', 'అగ్రిగేటర్ వివరాలు')}
                </h4>
                <p className="text-[11px] text-gray-500">
                  {L('Shown to buyers on your profile', 'మీ ప్రొఫైల్‌లో కొనుగోలుదారులకు కనిపిస్తుంది')}
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
                  {L('Person behind the organisation', 'సంస్థ నిర్వాహకుడి పేరు')}
                </label>
                <input
                  type="text"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  maxLength={80}
                  placeholder={L('Full name', 'పూర్తి పేరు')}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
                  {L('How we aggregate', 'మేము ఎలా సేకరిస్తాము')}
                </label>
                <p className="text-[11px] text-gray-500 mb-2">
                  {L(
                    'How you source, handle and pay the farmers you work with.',
                    'మీరు రైతుల నుండి ఎలా సేకరిస్తారు, ఎలా చెల్లిస్తారు.',
                  )}
                </p>
                <textarea
                  value={howWeAggregate}
                  onChange={(e) => setHowWeAggregate(e.target.value)}
                  maxLength={800}
                  rows={4}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
                  {L('Certificate of Business', 'వ్యాపార ధృవీకరణ పత్రం')}
                </label>
                {existingBizCertUrl && !bizCertPreview ? (
                  <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl p-3">
                    <span className="text-green-700 font-semibold text-sm">{tx.certUploaded}</span>
                    <a href={existingBizCertUrl} target="_blank" rel="noopener noreferrer"
                      className="text-xs text-green-700 underline font-semibold ml-auto">{tx.viewCertificate}</a>
                    <button type="button" onClick={() => setExistingBizCertUrl('')}
                      className="text-xs text-red-500 underline">{tx.removeCert}</button>
                  </div>
                ) : (
                  <ProfilePhotoUpload
                    preview={bizCertPreview}
                    existingUrl=""
                    onPick={(e) => handlePickFile(e, setBizCertFile, setBizCertPreview, bizCertPreview)}
                    onClear={() => { if (bizCertPreview) URL.revokeObjectURL(bizCertPreview); setBizCertFile(null); setBizCertPreview('') }}
                    takeLabel={tx.takePhoto}
                    galleryLabel={tx.uploadCert}
                    aspectClass="aspect-[4/3]"
                  />
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
                  {L('Certificate of Organic produce', 'సేంద్రియ ధృవీకరణ పత్రం')}
                </label>
                <p className="text-[11px] text-gray-500 mb-2">
                  {L(
                    'Aggregators may list produce from organic farmers only.',
                    'అగ్రిగేటర్లు సేంద్రియ రైతుల పంటలను మాత్రమే జాబితా చేయగలరు.',
                  )}
                </p>
                {existingOrgCertUrl && !orgCertPreview ? (
                  <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl p-3">
                    <span className="text-green-700 font-semibold text-sm">{tx.certUploaded}</span>
                    <a href={existingOrgCertUrl} target="_blank" rel="noopener noreferrer"
                      className="text-xs text-green-700 underline font-semibold ml-auto">{tx.viewCertificate}</a>
                    <button type="button" onClick={() => setExistingOrgCertUrl('')}
                      className="text-xs text-red-500 underline">{tx.removeCert}</button>
                  </div>
                ) : (
                  <ProfilePhotoUpload
                    preview={orgCertPreview}
                    existingUrl=""
                    onPick={(e) => handlePickFile(e, setOrgCertFile, setOrgCertPreview, orgCertPreview)}
                    onClear={() => { if (orgCertPreview) URL.revokeObjectURL(orgCertPreview); setOrgCertFile(null); setOrgCertPreview('') }}
                    takeLabel={tx.takePhoto}
                    galleryLabel={tx.uploadCert}
                    aspectClass="aspect-[4/3]"
                  />
                )}
              </div>
            </>
          )}

          {/* ── Section 2: Pickup & Schedule ── */}
          <div className="pt-3 border-t-2 border-green-100">
            <h4 className="text-sm font-extrabold text-green-800">{L('Pickup & Schedule', 'పికప్ & షెడ్యూల్')}</h4>
            <p className="text-[11px] text-gray-500">{L('Where and when buyers collect', 'కొనుగోలుదారులు ఎక్కడ, ఎప్పుడు తీసుకుంటారు')}</p>
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {L('Farm Address', 'పొలం చిరునామా')}
            </label>
            <p className="text-[11px] text-gray-500 mb-2 leading-snug">
              {L('Where should the delivery rider come to collect the harvest? Include door number, street and landmark.', 'డెలివరీ రైడర్ ఎక్కడకు వచ్చి కోత తీసుకోవాలి? డోర్ నంబర్, వీధి, ల్యాండ్‌మార్క్ ఇవ్వండి.')}
            </p>
            <textarea
              value={farmAddress}
              onChange={(e) => setFarmAddress(e.target.value)}
              rows={3}
              maxLength={400}
              placeholder={L('H. No. 12-34, Mango Grove Road, near water tank, Anand Nagar', 'ఇం. నం. 12-34, మామిడి తోట రోడ్, నీటి ట్యాంక్ దగ్గర, ఆనంద్ నగర్')}
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none resize-none"
            />
          </div>

          {/* Social channels. A farm page a buyer can go and look at does more
              for trust than anything we can say about a new seller ourselves.
              All optional — the profile shows only what's filled in. */}
          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {L('Your channels (optional)', 'మీ ఛానెల్‌లు')}
            </label>
            <p className="text-[11px] text-gray-500 mb-2 leading-snug">
              {L('Already post about your farm? Add the links and buyers can follow you.', 'మీ పొలం గురించి పోస్ట్ చేస్తున్నారా? లింక్‌లు జోడిస్తే కొనుగోలుదారులు ఫాలో అవుతారు.')}
            </p>
            <div className="space-y-2">
              {([
                { label: 'Facebook',  icon: '📘', value: facebookUrl,  set: setFacebookUrl,  ph: 'facebook.com/yourfarm' },
                { label: 'Instagram', icon: '📸', value: instagramUrl, set: setInstagramUrl, ph: 'instagram.com/yourfarm' },
                { label: 'YouTube',   icon: '▶️', value: youtubeUrl,   set: setYoutubeUrl,   ph: 'youtube.com/@yourfarm' },
              ] as const).map((row) => (
                <div key={row.label}>
                  <div className="flex items-center gap-2">
                    <span className="w-8 text-center text-lg" aria-hidden>{row.icon}</span>
                    <input
                      type="url"
                      inputMode="url"
                      aria-label={row.label}
                      value={row.value}
                      onChange={(e) => row.set(e.target.value.slice(0, 300))}
                      placeholder={row.ph}
                      className="flex-1 min-w-0 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
                    />
                  </div>
                  {row.value.trim() && !isLikelyUrl(row.value) && (
                    <p className="text-[11px] text-amber-700 mt-1 ml-10">
                      {L('That does not look like a link.', 'ఇది లింక్‌లా లేదు.')}
                    </p>
                  )}
                </div>
              ))}

              {/* Any other link: a WhatsApp group, Telegram channel, website… */}
              {hasOtherLinks && otherLinks.map((row, i) => (
                <div key={i} className="rounded-xl border border-gray-200 bg-gray-50 p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 text-center text-lg" aria-hidden>🔗</span>
                    <input
                      type="text"
                      aria-label={L(`Name of link ${i + 1}`, `లింక్ ${i + 1} పేరు`)}
                      value={row.label}
                      onChange={(e) => setOtherLink(i, { label: e.target.value.slice(0, MAX_LINK_LABEL) })}
                      placeholder={L('Name, e.g. Our WhatsApp group', 'పేరు, ఉదా. మా వాట్సాప్ గ్రూప్')}
                      className="flex-1 min-w-0 border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:border-green-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setOtherLinks((rows) => rows.filter((_, j) => j !== i))}
                      aria-label={L(`Remove link ${i + 1}`, `లింక్ ${i + 1} తీసివేయండి`)}
                      className="w-10 h-10 shrink-0 rounded-xl text-gray-500 active:bg-gray-200 text-lg"
                    >
                      ✕
                    </button>
                  </div>
                  <input
                    type="url"
                    inputMode="url"
                    aria-label={L(`Link ${i + 1}`, `లింక్ ${i + 1}`)}
                    value={row.url}
                    onChange={(e) => setOtherLink(i, { url: e.target.value.slice(0, MAX_LINK_URL) })}
                    placeholder="chat.whatsapp.com/..."
                    className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm bg-white focus:border-green-500 focus:outline-none"
                  />
                  {row.url.trim() && !isLikelyUrl(row.url) && (
                    <p className="text-[11px] text-amber-700">
                      {L('That does not look like a link.', 'ఇది లింక్‌లా లేదు.')}
                    </p>
                  )}
                </div>
              ))}
              {hasOtherLinks && otherLinks.length < MAX_OTHER_LINKS && (
                <button
                  type="button"
                  onClick={() => setOtherLinks((rows) => [...rows, { label: '', url: '' }])}
                  className="w-full min-h-[44px] rounded-xl border-2 border-dashed border-green-600 text-green-700 text-sm font-bold active:bg-green-50"
                >
                  ➕ {L('Add another link (WhatsApp group, website…)', 'మరో లింక్ జోడించండి (వాట్సాప్ గ్రూప్, వెబ్‌సైట్…)')}
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
              {tx.pickupLocationsLabel}
            </label>
            <p className="text-[11px] text-gray-500 mb-2 leading-snug">
              {tx.pickupLocationsHelp}
            </p>
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                placeholder={tx.pickupPlaceholder}
                value={newPickup}
                onChange={(e) => setNewPickup(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); addPickup() }
                }}
                className="flex-1 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={addPickup}
                className="bg-green-700 text-white font-bold px-4 rounded-xl text-sm"
              >
                {tx.addBtn}
              </button>
            </div>
            {pickupLocations.length === 0 && (
              <p className="text-[11px] text-gray-400 italic">
                {L('Add a pickup location above to set its timings.', 'సమయాలు సెట్ చేయడానికి పైన పికప్ స్థలాన్ని జోడించండి.')}
              </p>
            )}

            {/* Each pickup location carries its own pickup timings. */}
            <div className="space-y-4 mt-1">
              {pickupLocations.map((loc) => {
                const timings = schedule[loc] ?? []
                return (
                  <div key={loc} className="border border-green-200 rounded-2xl overflow-hidden">
                    <div className="flex items-center justify-between bg-green-50 px-3 py-2.5 border-b border-green-100">
                      <span className="text-sm font-bold text-green-900 truncate">📍 {loc}</span>
                      <button
                        type="button"
                        onClick={() => removePickup(loc)}
                        className="text-red-500 text-xs font-bold active:text-red-700 whitespace-nowrap"
                        aria-label={`Remove ${loc}`}
                      >
                        {L('✕ Remove location', 'స్థలం తీసివేయి')}
                      </button>
                    </div>

                    <div className="p-3">
                      {/* Whom the buyer calls at THIS point. Usually the shop
                          or the person who keeps the produce there, which is
                          why it is per-location and not the farmer's number. */}
                      <div className="mb-3">
                        <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide block mb-1">
                          {L('Contact number here (optional)', 'ఇక్కడి ఫోన్ నంబర్')}
                        </label>
                        <div className="flex gap-2">
                          <span className="flex items-center px-3 bg-white border border-gray-200 rounded-xl text-sm text-gray-600 font-medium">
                            +91
                          </span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            value={pickupPhones[loc] ?? ''}
                            onChange={(e) =>
                              setPickupPhones((prev) => ({
                                ...prev,
                                [loc]: e.target.value.replace(/\D/g, '').slice(0, 10),
                              }))
                            }
                            maxLength={10}
                            placeholder={L('Shop / contact at this point', 'ఈ స్థలంలో సంప్రదించే నంబర్')}
                            className="flex-1 border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
                          />
                        </div>
                        <p className="text-[11px] text-gray-500 mt-1 leading-snug">
                          {L('Buyers see this number with the pickup address.', 'పికప్ చిరునామాతో పాటు కొనుగోలుదారులకు ఈ నంబర్ కనిపిస్తుంది.')}
                        </p>
                        {(() => {
                          const d = (pickupPhones[loc] ?? '').replace(/\D/g, '')
                          return d.length > 0 && d.length < 10 ? (
                            <p className="text-[11px] text-red-600 mt-1">
                              {L('Enter a 10-digit number, or leave it blank.', '10 అంకెల నంబర్ ఇవ్వండి, లేదా ఖాళీగా వదిలేయండి.')}
                            </p>
                          ) : null
                        })()}
                      </div>

                      <p className="text-[11px] text-gray-500 mb-2 leading-snug">
                        {L('Days & times buyers can pick up from here.', 'ఇక్కడ నుండి కొనుగోలుదారులు పికప్ చేసుకునే రోజులు & సమయాలు.')}
                      </p>

                      <div className="space-y-3">
                        {timings.map((slot, idx) => (
                          <div key={idx} className="border border-gray-200 rounded-xl p-3 bg-gray-50">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[11px] font-bold text-gray-500">
                                {L('Timing', 'సమయం')} {idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeTiming(loc, idx)}
                                className="text-red-500 text-xs font-bold active:text-red-700"
                              >
                                {L('✕ Remove', 'తీసివేయి')}
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-2 mb-3">
                              {ALL_DAYS.map((day) => (
                                <button
                                  key={day}
                                  type="button"
                                  onClick={() => toggleTimingDay(loc, idx, day)}
                                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                                    slot.days.includes(day)
                                      ? 'bg-green-700 text-white border-green-700'
                                      : 'bg-white text-gray-600 border-gray-200'
                                  }`}
                                >
                                  {day.slice(0, 3)}
                                </button>
                              ))}
                            </div>
                            {slot.days.length > 0 && (
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <p className="text-[11px] text-gray-500 mb-1">{tx.pickupFrom}</p>
                                  <input
                                    type="time"
                                    value={slot.time_from}
                                    onChange={(e) => setTimingTime(loc, idx, 'time_from', e.target.value)}
                                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:border-green-500 focus:outline-none"
                                  />
                                </div>
                                <div>
                                  <p className="text-[11px] text-gray-500 mb-1">{tx.pickupTo}</p>
                                  <input
                                    type="time"
                                    value={slot.time_to}
                                    onChange={(e) => setTimingTime(loc, idx, 'time_to', e.target.value)}
                                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:border-green-500 focus:outline-none"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => addTiming(loc)}
                        className="mt-2 text-sm font-bold text-green-700 active:text-green-900"
                      >
                        {L('+ Add timing', 'సమయం జోడించు')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* The UPI ID field that sat here is gone (2026-11-04): buyers pay
              through Cashfree, and the weekly payout goes to the bank account
              in Payout details below. It lived on the public farmer record,
              where anyone could read — and change — it. */}
          {/* ── Payout Details ── where the weekly payment goes. Saves through
              its own session-gated API route; bank details never live on the
              farmer record. */}
          <PayoutDetailsForm />

          {/* Change Password */}
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => { setShowPwSection((v) => !v); setPwError(''); setPwSuccess(false) }}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-700 bg-gray-50 active:bg-gray-100"
            >
              <span>{L('🔑 Change Password', 'పాస్‌వర్డ్ మార్చండి')}</span>
              <span className="text-gray-400 text-lg leading-none">{showPwSection ? '−' : '+'}</span>
            </button>

            {showPwSection && (
              <div className="px-4 py-3 space-y-3">
                {pwSuccess ? (
                  <p className="text-sm text-green-700 bg-green-50 rounded-xl px-3 py-2 text-center font-semibold">
                    {L('✓ Password updated!', 'పాస్‌వర్డ్ మార్చబడింది!')}
                  </p>
                ) : (
                  <>
                    <input
                      type="password"
                      placeholder={L('Current password', 'ప్రస్తుత పాస్‌వర్డ్')}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
                    />
                    <input
                      type="password"
                      placeholder={L('New password', 'కొత్త పాస్‌వర్డ్')}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
                    />
                    <input
                      type="password"
                      placeholder={L('Confirm password', 'నిర్ధారించండి')}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
                    />
                    {pwError && (
                      <p className="text-xs text-red-600 bg-red-50 rounded-xl px-3 py-2">{pwError}</p>
                    )}
                    <button
                      onClick={handleChangePassword}
                      disabled={pwLoading || !currentPassword || newPassword.length < 6}
                      className="w-full bg-gray-800 text-white font-bold py-3 rounded-xl text-sm disabled:opacity-50 active:bg-gray-900"
                    >
                      {pwLoading ? L('Updating…', 'మారుస్తోంది…') : L('Update Password', 'పాస్‌వర్డ్ అప్‌డేట్ చేయండి')}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Delivery settings (2026-11-27): set once here, used by every
              produce — its own Save, so it never waits on the profile form. */}
          <div className="rounded-2xl border border-gray-200 p-3">
            <DeliverySettingsCard endpoint="/api/farmer/delivery-settings" fetcher={farmerFetch} L={L} />
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{error}</p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 border-2 border-gray-300 text-gray-700 font-bold py-4 rounded-xl text-base disabled:opacity-50 active:bg-gray-50"
            >
              {tx.cancel}
            </button>
            <button
              onClick={handleSave}
              disabled={loading || !name.trim() || !village.trim()}
              className="flex-1 bg-green-700 text-white font-bold py-4 rounded-xl text-base disabled:opacity-50 active:bg-green-800"
            >
              {loading ? tx.saving : tx.saveProfile}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ─── Reusable photo upload widget for profile modal ────────── */
function ProfilePhotoUpload({
  preview,
  existingUrl,
  onPick,
  onClear,
  takeLabel,
  galleryLabel,
  aspectClass,
}: {
  preview: string
  existingUrl: string
  onPick: (e: React.ChangeEvent<HTMLInputElement>) => void
  onClear: () => void
  takeLabel: string
  galleryLabel: string
  aspectClass: string
}) {
  const shown = preview || existingUrl
  if (shown) {
    return (
      <div className={`relative ${aspectClass} rounded-xl overflow-hidden border border-gray-200 bg-gray-50`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shown} alt="" className="w-full h-full object-cover" />
        <button
          type="button"
          onClick={onClear}
          className="absolute top-2 right-2 bg-white/90 text-gray-700 rounded-full w-8 h-8 flex items-center justify-center text-base font-bold shadow"
        >
          ×
        </button>
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="flex items-center justify-center gap-2 border-2 border-dashed border-green-300 rounded-xl py-4 px-2 text-green-700 text-xs font-bold cursor-pointer active:bg-green-50">
        <span>📷</span> {takeLabel}
        <input type="file" accept="image/*" onChange={onPick} className="hidden" />
      </label>
      <label className="flex items-center justify-center gap-2 border-2 border-dashed border-green-300 rounded-xl py-4 px-2 text-green-700 text-xs font-bold cursor-pointer active:bg-green-50">
        <span>🖼</span> {galleryLabel}
        <input type="file" accept="image/*" onChange={onPick} className="hidden" />
      </label>
    </div>
  )
}

function Field({
  label,
  placeholder,
  value,
  onChange,
  type = 'text',
}: {
  label: string
  placeholder?: string
  value: string
  onChange: (v: string) => void
  type?: string
}) {
  return (
    <div>
      <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide block mb-1.5">
        {label}
      </label>
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
      />
    </div>
  )
}

/* ─── Produce listing form ──────────────────────────────────── */
/* The Add/Edit produce form. A wrapper only for "Copy from my produce":
 * copying re-opens the screens pre-filled from that produce (a fresh mount,
 * so every initial value comes from the copy). */
function ProduceListingForm(props: Omit<Parameters<typeof ProduceListingFormInner>[0], 'templateData' | 'onCopy'>) {
  const [template, setTemplate] = useState<ListingRow | null>(null)
  return (
    <ProduceListingFormInner
      key={template?.id ?? 'new'}
      {...props}
      templateData={template}
      onCopy={props.editData ? undefined : (row) => {
        // Whatever was typed before the copy is replaced, so its draft goes too.
        clearDraft(draftKey('produce', props.farmerId, null))
        setTemplate(row)
      }}
    />
  )
}

function ProduceListingFormInner({
  farmerId,
  farmerSlug = '',
  farmerRegion = '',
  // Name + village only feed the preview's farmer card — the buyer's page shows
  // who is selling right under the price, so a preview without it isn't the page.
  farmerName = '',
  farmerVillage = '',
  defaultMethod,
  farmerSoilPh = null,
  editData,
  onClose,
  onPublished,
  pinnedHeader = false,
  initialSaleMode = null,
  templateData = null,
  onCopy,
}: {
  /** A NEW form starts on this way of selling ('wholesale' from Sell bulk). Ignored when editing. */
  initialSaleMode?: SaleMode | null
  farmerId: string
  farmerSlug?: string
  farmerRegion?: string
  farmerName?: string
  farmerVillage?: string
  defaultMethod: string
  farmerSoilPh?: number | null
  editData?: ListingRow | null
  onClose: () => void
  onPublished: (saved?: Partial<ListingRow>) => void
  // Pin the header (and its ✕) to the top while the form scrolls. Only for the
  // overlay usages, which have their own scroll container: rendered inline in
  // the dashboard the form scrolls with the page, whose sticky GlobalNav owns
  // top-0 and would swallow it.
  pinnedHeader?: boolean
  /** A NEW form pre-filled from one of the farmer's produce ("Copy from my produce"). */
  templateData?: ListingRow | null
  /** New forms only: the farmer picked a produce to copy. */
  onCopy?: (row: ListingRow) => void
}) {
  const { tx, L } = useLang()
  // Phone Back closes this sheet, not the dashboard (2026-11-05).
  useBackToClose(true, () => close())
  const isEdit = !!editData
  // Initial values: the produce being edited, else the one being copied.
  // Stock and dates are never copied — they belong to the old harvest.
  const seed = editData ?? templateData ?? null
  const [name, setName] = useState(seed?.name ?? '')
  const [variety, setVariety] = useState(seed?.variety ?? '')
  const [emoji, setEmoji] = useState(seed?.emoji ?? '🌿')
  const [qty, setQty] = useState(editData?.stock_qty != null ? String(editData.stock_qty) : '')
  // Availability is a date range (From → To) plus a harvesting cadence. Guard
  // against full timestamps so the <input type="date"> always receives
  // YYYY-MM-DD.
  //
  // These four went input-less in June when the harvests model landed, kept
  // only so a save wouldn't wipe the columns. They are back because the buyer
  // side now needs them: when a harvest is finished the shop offers a pre-order
  // and has to say WHEN the next pick is due, which is exactly what the cadence
  // answers (src/lib/harvestSchedule.ts).
  const [availFrom, setAvailFrom] = useState(editData?.availability_from ? editData.availability_from.slice(0, 10) : '')
  const [availTo, setAvailTo] = useState(editData?.availability_to ? editData.availability_to.slice(0, 10) : '')
  const [harvestFreq, setHarvestFreq] = useState(seed?.harvest_frequency ?? '')
  const [harvestFreqCount, setHarvestFreqCount] = useState(
    seed?.harvest_frequency_count != null ? String(seed.harvest_frequency_count) : '',
  )

  // What the buyer would be told if this produce ran out today. Shown under the
  // cadence so the farmer can see the promise they are making before they make
  // it — the same function the pre-order dialog and the stored expected date use.
  const nextPickPreview = (() => {
    const iso = nextHarvestDate({
      lastHarvestedAt: editData?.harvest_date ?? null,
      frequency: harvestFreq,
      frequencyCount: harvestFreqCount ? Number(harvestFreqCount) : null,
      availabilityTo: availTo || null,
    })
    return iso ? formatHarvestDate(iso) : null
  })()
  // Harvest date & time is no longer set on the produce itself — it now lives
  // per-pick in the harvests model (HarvestManager below). We still read any
  // existing value so a save preserves it rather than wiping the column; there
  // is no input or setter (like availFrom / harvestFreq above).
  const [harvestDate] = useState(() => {
    if (!editData?.harvest_date) return ''
    const d = new Date(editData.harvest_date)
    if (isNaN(d.getTime())) return ''
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
    return d.toISOString().slice(0, 16)
  })
  // Shelf life (days) — how long this produce stays fresh. A produce-level
  // property (the harvest just records when + how much).
  const [shelfLifeDays, setShelfLifeDays] = useState(
    seed?.shelf_life_days != null ? String(seed.shelf_life_days) : '',
  )
  const [farmingMethod, setFarmingMethod] = useState(seed?.method ?? defaultMethod ?? 'natural')
  const [price1, setPrice1] = useState(seed?.price_tier_1_price != null ? String(seed.price_tier_1_price) : '')
  const [price1Qty, setPrice1Qty] = useState(seed?.price_tier_1_qty != null ? String(seed.price_tier_1_qty) : '5')
  const [price2, setPrice2] = useState(seed?.price_tier_2_price != null ? String(seed.price_tier_2_price) : '')
  const [price2Qty, setPrice2Qty] = useState(seed?.price_tier_2_qty != null ? String(seed.price_tier_2_qty) : '20')
  const [price3, setPrice3] = useState(seed?.price_tier_3_price != null ? String(seed.price_tier_3_price) : '')
  const [description, setDescription] = useState(seed?.description ?? '')
  const [brix, setBrix] = useState(seed?.brix != null ? String(seed.brix) : '')
  const [soc, setSoc] = useState(seed?.soil_organic_carbon != null ? String(seed.soil_organic_carbon) : '')
  // Soil pH defaults from the farm profile but can be overridden per produce.
  const [soilPh, setSoilPh] = useState(
    seed?.soil_ph != null ? String(seed.soil_ph) : (farmerSoilPh != null ? String(farmerSoilPh) : ''),
  )
  // Chemicals / pesticide info reuses the existing pesticide_result column.
  const [pesticide, setPesticide] = useState(seed?.pesticide_result ?? '')
  const [howWeGrow, setHowWeGrow] = useState(seed?.how_we_grow ?? '')
  const [videoUrl, setVideoUrl] = useState(seed?.video_url ?? '')
  // #9 — explicit produce category (drives the consumer category filter).
  const [category, setCategory] = useState(seed?.category ?? '')
  const [unit, setUnit] = useState(seed?.unit ?? 'kg')
  // Smallest quantity a buyer may order. Stored on the listing, so every
  // harvest under it inherits the same step. '1' is the existing behaviour.
  const [saleStep, setSaleStep] = useState(
    seed?.sale_step != null ? String(seed.sale_step) : '1',
  )
  // Retail packs (client card 2026-11-10): kg/gram only, '' = sold loose.
  const [initialPack] = useState(() => retailPackFormFromRow(seed as Record<string, unknown> | null | undefined))
  const [retailPackSize, setRetailPackSize] = useState(initialPack.packSize)
  const [retailPackPrice, setRetailPackPrice] = useState(initialPack.packPrice)
  const [retailPackTiers, setRetailPackTiers] = useState<PackTierForm[]>(initialPack.tiers)
  // Whether this server has the pack columns (a listing loaded with select('*')).
  const rowHasPacks = !!editData && 'retail_pack_size' in editData
  // Aggregators: which of their farmers grows this produce. Asked here, once,
  // instead of on every harvest (client request 2026-08-14). Renders nothing
  // for a plain farmer.
  const [sourceFarmerId, setSourceFarmerId] = useState(seed?.source_farmer_id ?? '')
  const { isAggregator, sourceFarmers, noSourceFarmers, addSourceFarmer } = useSourceFarmers(farmerId)
  // #11 — delivery method for this listing: pickup only, farmer courier, or both.
  // Courier collects a flat charge within a radius (km) the farmer sets.
  // New produce starts with nothing picked — the farmer has to choose (see
  // parseDeliveryMode). Editing keeps what was saved.
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode | null>(
    seed ? (parseDeliveryMode(seed.delivery_mode) ?? 'pickup') : null,
  )
  // Courier: Local (radius, who pays, charge) or Cargo (ToPay services, who
  // pays) — the Delivery step (client card 2026-11-10, src/lib/courierOptions.ts).
  const [courier, setCourier] = useState<CourierForm>(() => courierFormFromRow(seed as Record<string, unknown> | null | undefined))
  // The profile's delivery settings (2026-11-27), once loaded by the summary
  // in the Delivery step: undefined = not loaded yet (the server checks).
  const [deliverySettings, setDeliverySettings] = useState<DeliverySettings | null | undefined>(undefined)
  // Local only / Transportable across AP & TG (2026-11-05).
  // Retail / Wholesale / Both, and the wholesale details (src/lib/wholesale.ts).
  const [wholesale, setWholesale] = useState<WholesaleForm>(() => {
    const f = wholesaleFormFromRow(seed as Record<string, unknown> | null | undefined)
    return !editData && initialSaleMode ? { ...f, saleMode: initialSaleMode } : f
  })
  // Whether this server has the wholesale columns. A listing loaded with
  // select('*') carries sale_mode once the migration has run.
  const rowHasWholesale = !!editData && 'sale_mode' in editData
  // One ordered list: item 0 is the cover (image_url), the rest are extras.
  const [photos, setPhotos] = useState<PhotoItem[]>(() => photosFromSaved(seed?.image_url, seed?.image_urls))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // Set when the save went through but the sale step could not be stored,
  // because scripts/sale-step-migration.sql has not run on this environment.
  // A silent drop is what made the step look broken in the first place.
  const [stepNotSaved, setStepNotSaved] = useState(false)
  const [preview, setPreview] = useState(false)
  const [published, setPublished] = useState(false)
  const [publishedSlug, setPublishedSlug] = useState('')
  const [saved, setSaved] = useState(false)
  // Suggested price range the zone moderator set for this crop (MOD-8.4).
  const [priceHint, setPriceHint] = useState<{ min_price: number | null; max_price: number | null; unit: string } | null>(null)

  // ── Draft: the form survives the page reloading (2026-11-05). Android often
  // closes the browser tab while the camera app is open; on the ✓ the page
  // reloaded to the dashboard and everything typed was lost. The form saves
  // itself on the phone as it is filled in (src/lib/formDraft.ts) and is
  // restored, filled in, when it opens again. Cleared on save or on purpose.
  const draftK = draftKey('produce', farmerId, editData?.id ?? null)
  const draftNow = {
    name, variety, emoji, qty, availFrom, availTo, harvestFreq, harvestFreqCount, shelfLifeDays, farmingMethod,
    price1, price1Qty, price2, price2Qty, price3, description, brix, soc, soilPh, pesticide, howWeGrow, videoUrl,
    category, unit, saleStep, sourceFarmerId, deliveryMode: deliveryMode ?? '', courier,
    wholesale, photos: draftPhotos(photos), retailPackSize, retailPackPrice, retailPackTiers,
  }
  type ProduceDraft = typeof draftNow
  useEffect(() => {
    const d = readDraft<Partial<ProduceDraft>>(draftK)
    if (!d) return
    const str = (v: unknown, keep: string) => (typeof v === 'string' ? v : keep)
    setName((x) => str(d.name, x)); setVariety((x) => str(d.variety, x)); setEmoji((x) => str(d.emoji, x)); setQty((x) => str(d.qty, x))
    setAvailFrom((x) => str(d.availFrom, x)); setAvailTo((x) => str(d.availTo, x)); setHarvestFreq((x) => str(d.harvestFreq, x))
    setHarvestFreqCount((x) => str(d.harvestFreqCount, x)); setShelfLifeDays((x) => str(d.shelfLifeDays, x)); setFarmingMethod((x) => str(d.farmingMethod, x))
    setPrice1((x) => str(d.price1, x)); setPrice1Qty((x) => str(d.price1Qty, x)); setPrice2((x) => str(d.price2, x)); setPrice2Qty((x) => str(d.price2Qty, x)); setPrice3((x) => str(d.price3, x))
    setDescription((x) => str(d.description, x)); setBrix((x) => str(d.brix, x)); setSoc((x) => str(d.soc, x)); setSoilPh((x) => str(d.soilPh, x))
    setPesticide((x) => str(d.pesticide, x)); setHowWeGrow((x) => str(d.howWeGrow, x)); setVideoUrl((x) => str(d.videoUrl, x)); setCategory((x) => str(d.category, x))
    setUnit((x) => str(d.unit, x)); setSaleStep((x) => str(d.saleStep, x)); setSourceFarmerId((x) => str(d.sourceFarmerId, x))
    if (typeof d.deliveryMode === 'string' && d.deliveryMode) setDeliveryMode(d.deliveryMode as DeliveryMode)
    if (d.courier && typeof d.courier === 'object') setCourier((c) => ({ ...c, ...(d.courier as CourierForm) }))
    if (d.wholesale && typeof d.wholesale === 'object') setWholesale((w) => ({ ...w, ...(d.wholesale as WholesaleForm) }))
    setRetailPackSize((x) => str(d.retailPackSize, x)); setRetailPackPrice((x) => str(d.retailPackPrice, x))
    if (Array.isArray(d.retailPackTiers)) setRetailPackTiers(d.retailPackTiers as PackTierForm[])
    if (Array.isArray(d.photos) && d.photos.length) setPhotos((cur) => (cur.some((p) => p.file) ? cur : (d.photos as PhotoItem[])))
    // Once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const draftJson = JSON.stringify(draftNow)
  useEffect(() => {
    const t = setTimeout(() => {
      const d = JSON.parse(draftJson) as ProduceDraft
      // A new form untouched beyond its defaults is not worth keeping.
      if (editData || draftHasContent(d, ['emoji', 'unit', 'price1Qty', 'price2Qty', 'farmingMethod', 'shelfLifeDays', 'saleStep', 'harvestFreqCount', 'wholesale', 'courier', 'retailPackTiers'])) writeDraft(draftK, d)
    }, 400)
    return () => clearTimeout(t)
  }, [draftJson, draftK, editData])
  // Closed or saved on purpose: forget the draft.
  const close = () => { clearDraft(draftK); onClose() }

  // When the produce name settles, ask the moderator's price guideline for the
  // zone. Debounced so typing "Tomato" doesn't fire seven requests. Guidance
  // only — it never blocks what the farmer can enter.
  useEffect(() => {
    const crop = name.trim()
    if (!crop || !farmerRegion) { setPriceHint(null); return }
    let cancelled = false
    const t = setTimeout(() => {
      fetch(`/api/prices?crop=${encodeURIComponent(crop)}&region=${encodeURIComponent(farmerRegion)}`)
        .then((r) => r.json())
        .then((j) => { if (!cancelled) setPriceHint(j?.price ?? null) })
        .catch(() => { if (!cancelled) setPriceHint(null) })
    }, 400)
    return () => { cancelled = true; clearTimeout(t) }
  }, [name, farmerRegion])

  // One-time signed link to the seller's own folder (security fix).
  const uploadImage = async (file: File): Promise<string | null> => {
    const r = await uploadFarmImage(file, 'produce')
    if (r.err) { setError(`Image ${r.err.charAt(0).toLowerCase()}${r.err.slice(1)}`); return null }
    return r.url
  }

  const previewData: PreviewData = {
    name: name || 'Harvest name',
    variety: variety || '',
    emoji,
    price: price1 || '—',
    method: farmingMethod,
    stock: qty || '—',
    unit,
    step: resolveSaleStep(unit, saleStep),
    images: photos.map((p) => p.url),
    tier1Qty: price1Qty,
    price2,
    tier2Qty: price2Qty,
    price3,
    category,
    brix,
    soilPh,
    pesticide,
    description,
    howWeGrow,
    videoUrl,
    farmerName,
    farmerVillage,
    isAggregator,
  }

  // Both: wholesale must be cheaper than every retail price (decision 2026-11-05).
  // Shown live under the two price boxes, and blocks the save.
  // Packs are compared as ₹ per unit (perUnitPriceRow).
  const retailSell: RetailSellForm = {
    price: price1, tier1Qty: price1Qty, price2, price2Qty, price3, saleStep,
    packSize: retailPackSize, packPrice: retailPackPrice, packTiers: retailPackTiers,
  }
  const onRetailSell = (p: Partial<RetailSellForm>) => {
    if (p.price !== undefined) setPrice1(p.price)
    if (p.tier1Qty !== undefined) setPrice1Qty(p.tier1Qty)
    if (p.price2 !== undefined) setPrice2(p.price2)
    if (p.price2Qty !== undefined) setPrice2Qty(p.price2Qty)
    if (p.price3 !== undefined) setPrice3(p.price3)
    if (p.saleStep !== undefined) setSaleStep(p.saleStep)
    if (p.packSize !== undefined) setRetailPackSize(p.packSize)
    if (p.packPrice !== undefined) setRetailPackPrice(p.packPrice)
    if (p.packTiers !== undefined) setRetailPackTiers(p.packTiers)
  }
  const retailPacked = offersRetail(wholesale.saleMode) && unitAllowsRetailPacks(unit) && retailPackSize !== ''
  const bothPriceErr = bothPricesError(perUnitPriceRow(wholesale, retailSell, unit))

  // ── The screens (src/lib/produceWizard.ts, farmers' complaint 2026-12-15):
  // one question per screen, must-fill first, the optional details together,
  // then Check & Publish. A new produce starts at the picture grid; an edit
  // opens on Check, where every row jumps to its screen.
  const steps = wizardSteps({ isAggregator })
  const [step, setStep] = useState<WizardStep>(firstWizardStep(isEdit))
  const formTop = useRef<HTMLDivElement>(null)
  const [previewQty, setPreviewQty] = useState<number | null>(null)
  // The same rules as Publish (and the server), asked screen by screen.
  const stepError = (s: WizardStep): string | null => {
    switch (s) {
      case 'what':
        return name.trim() ? null : tx.produceNameRequired
      case 'grower':
        return isAggregator && !sourceFarmerId ? L('Choose the farmer who grows this produce.', 'ఈ ఉత్పత్తిని పండించే రైతును ఎంచుకోండి.') : null
      case 'photo':
        return photos.length > 0 ? null : L(PHOTO_REQUIRED.en, PHOTO_REQUIRED.te)
      case 'price': {
        const n = Number(price1)
        if (needsRetailPrice(wholesale.saleMode) && !retailPacked && (!price1 || !Number.isFinite(n) || n <= 0)) return tx.priceRequired
        const pack = resolveRetailPack({ unit, packSize: retailPacked ? retailPackSize : '', packPrice: retailPackPrice, tiers: retailPackTiers })
        if (!pack.ok) return L(pack.error.en, pack.error.te)
        const ws = resolveWholesaleForm(wholesale, unit)
        if (!ws.ok) return L(ws.error.en, ws.error.te)
        return bothPriceErr ? L(bothPriceErr.en, bothPriceErr.te) : null
      }
      case 'stock': {
        const d = parseInt(shelfLifeDays, 10)
        return shelfLifeDays && Number.isFinite(d) && d > 0 ? null : L('How many days does it stay fresh? Please fill it.', 'ఎన్ని రోజులు తాజాగా ఉంటుంది? దయచేసి నింపండి.')
      }
      case 'delivery': {
        if (!deliveryMode) return L('Choose a delivery method: Pickup only, I will courier, or Both.', 'డెలివరీ విధానం ఎంచుకోండి: పికప్ మాత్రమే, నేను డెలివరీ చేస్తా, లేదా రెండూ.')
        const c = resolveCourier({ deliveryMode, ...courier, settings: deliverySettings })
        return c.ok ? null : L(c.error.en, c.error.te)
      }
      default:
        return null
    }
  }
  const goTo = (s: WizardStep) => {
    setError('')
    setStep(s)
    // Each screen starts at its question, not wherever the last one was scrolled to.
    requestAnimationFrame(() => formTop.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const goNext = () => {
    const e = stepError(step)
    if (e) { setError(e); return }
    goTo(nextWizardStep(steps, step))
  }
  const goBack = prevWizardStep(steps, step)
  // A picture-grid tap fills the name and the sensible defaults; all editable.
  const pickProduce = (c: CatalogItem) => {
    setName(c.name)
    setEmoji(c.emoji)
    setCategory(c.category)
    setUnit(c.unit)
    setShelfLifeDays(String(c.shelfLifeDays))
    setError('')
  }
  // "Copy from my produce" — a farmer who sells tomatoes every week starts from
  // last week's tomatoes. New forms only; the list loads once.
  const [copyRows, setCopyRows] = useState<ListingRow[]>([])
  useEffect(() => {
    if (isEdit || !onCopy || templateData) return
    let off = false
    supabase.from('produce_listings').select('*').eq('farmer_id', farmerId).order('created_at', { ascending: false }).limit(12)
      .then(({ data }) => { if (!off) setCopyRows((data ?? []) as ListingRow[]) })
    return () => { off = true }
  }, [isEdit, onCopy, templateData, farmerId])

  const handlePublish = async () => {
    const failing = firstFailingStep(steps, stepError)
    if (failing) { setStep(failing.step); setError(failing.error); return }
    if (!name.trim()) { setError(tx.produceNameRequired); return }
    // A retail price is needed unless the produce is sold wholesale only.
    const price1Num = Number(price1)
    if (needsRetailPrice(wholesale.saleMode) && !retailPacked && (!price1 || !Number.isFinite(price1Num) || price1Num <= 0)) {
      setError(tx.priceRequired)
      return
    }
    // Retail packs: checked with the same rules as the server; the per-unit
    // columns (step, ₹/unit tiers) are derived from the pack.
    const packResult = resolveRetailPack({ unit, packSize: retailPacked ? retailPackSize : '', packPrice: retailPackPrice, tiers: retailPackTiers })
    if (!packResult.ok) { setError(L(packResult.error.en, packResult.error.te)); return }
    const packCols: Record<string, unknown> = retailPacked
      ? { ...packResult.columns, ...legacyColumnsForPack(packResult.columns) }
      // Loose: clear a saved pack, but only on a server that has the columns.
      : rowHasPacks ? { ...packResult.columns } : {}
    const wholesaleResult = resolveWholesaleForm(wholesale, unit)
    if (!wholesaleResult.ok) {
      setError(L(wholesaleResult.error.en, wholesaleResult.error.te))
      return
    }
    if (bothPriceErr) { setError(L(bothPriceErr.en, bothPriceErr.te)); return }
    // Retail on a server without the wholesale columns sends nothing extra, so
    // an un-migrated environment keeps saving exactly as before.
    const wholesaleCols = wholesaleColumnsToSend(wholesaleResult.columns, rowHasWholesale)
    // Shelf life is mandatory — it drives the freshness label buyers rely on.
    // (Harvest date/time is now per-pick in the harvests model, not on the
    // produce, so it's no longer required here.)
    const shelfNum = parseInt(shelfLifeDays, 10)
    if (!shelfLifeDays || !Number.isFinite(shelfNum) || shelfNum <= 0) {
      setError(L('Shelf life (days) is required.', 'తాజా (రోజులు) తప్పనిసరి.'))
      return
    }
    // An aggregator's produce has to name the farmer behind it — the DB trigger
    // refuses it otherwise, and the buyer's whole reason to trust an aggregator
    // is seeing who grew what they bought.
    if (isAggregator && !sourceFarmerId) {
      setError(L('Choose the farmer who grows this produce.', 'ఈ ఉత్పత్తిని పండించే రైతును ఎంచుకోండి.'))
      return
    }
    if (!deliveryMode) {
      setError(L('Choose a delivery method: Pickup only, I will courier, or Both.', 'డెలివరీ విధానం ఎంచుకోండి: పికప్ మాత్రమే, నేను డెలివరీ చేస్తా, లేదా రెండూ.'))
      return
    }
    // Delivery step: same rules as the server, which checks them again.
    const courierResult = resolveCourier({ deliveryMode, ...courier, settings: deliverySettings })
    if (!courierResult.ok) { setError(L(courierResult.error.en, courierResult.error.te)); return }
    const courierCols = courierResult.columns
    setLoading(true)
    setError('')

    // Upload new picks in order (cover first). Any failure stops the save —
    // uploadImage has already set the error — so no chosen photo is lost.
    const allImages = await resolvePhotoUrls(photos, uploadImage)
    if (!allImages) { setLoading(false); return }
    const imageUrl: string | null = allImages[0] ?? null

    // Harvest date+time (datetime-local, local time) → stored UTC ISO string.
    // Shelf life is an optional non-negative day count.
    const harvestDateIso = harvestDate ? new Date(harvestDate).toISOString() : null
    const shelfLifeVal = shelfLifeDays ? Math.max(0, parseInt(shelfLifeDays, 10)) : null

    if (isEdit && editData) {
      // Edit mode: always send all fields so clearing a value actually clears it in DB
      const editPayload: Record<string, unknown> = {
        name: name.trim(),
        emoji,
        method: farmingMethod,
        unit,
        variety: variety.trim() || null,
        stock_qty: qty ? Number(qty) : null,
        // A part-unit step is meaningless on piece/bunch, so it is forced back
        // to whole units when the farmer switches to one of those.
        sale_step: resolveSaleStep(unit, saleStep),
        description: description.trim() || null,
        brix: brix ? Number(brix) : null,
        soil_organic_carbon: soc ? Number(soc) : null,
        price_tier_1_price: price1 ? Number(price1) : null,
        price_tier_1_qty: price1 ? Number(price1Qty) : null,
        price_tier_2_price: price2 ? Number(price2) : null,
        price_tier_2_qty: price2 ? Number(price2Qty) : null,
        price_tier_3_price: price3 ? Number(price3) : null,
        price_tier_3_qty: price3 ? Number(Number(price2Qty) + 1) : null,
        image_url: imageUrl,
        availability_from: availFrom || null,
        availability_to: availTo || null,
        harvest_frequency: harvestFreq || null,
        harvest_frequency_count: harvestFreqCount ? Number(harvestFreqCount) : null,
        harvest_date: harvestDateIso,
        shelf_life_days: shelfLifeVal,
        delivery_mode: deliveryMode,
        // Courier type, cargo services, who pays, charge, radius and reach.
        ...courierCols,
        // Sent only by an aggregator: a plain farmer's payload is unchanged, and
        // sending null would trip the trigger on an environment where the
        // column doesn't exist yet.
        ...(isAggregator && sourceFarmerId ? { source_farmer_id: sourceFarmerId } : {}),
        ...wholesaleCols,
        ...packCols,
      }

      const sendEdit = async (body: Record<string, unknown>) => {
        const r = await farmerFetch('/api/farmer/update-listing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ listingId: editData.id, payload: body }),
        })
        return { res: r, json: await r.json().catch(() => ({})) }
      }

      let res: Response
      let json: { error?: string; status?: string }
      try {
        ;({ res, json } = await sendEdit(editPayload))
        // Pre-migration environment: retry without the step rather than losing
        // the farmer's whole edit to a column that doesn't exist yet.
        if (!res.ok && isMissingColumnError(json.error, 'sale_step')) {
          delete editPayload.sale_step
          ;({ res, json } = await sendEdit(editPayload))
          if (res.ok) setStepNotSaved(true)
        }
        if (!res.ok && isPackColumnMissing(json.error)) {
          setLoading(false)
          setError(L(PACKS_NOT_READY.en, PACKS_NOT_READY.te))
          return
        }
        if (!res.ok && isCourierColumnMissing(json.error)) {
          setLoading(false)
          setError(L(COURIER_NOT_READY.en, COURIER_NOT_READY.te))
          return
        }
        // Pre-migration environment for wholesale: retail just drops the
        // columns; a wholesale choice is refused rather than silently lost.
        if (!res.ok && isWholesaleColumnMissing(json.error)) {
          if (missingColumnAction(wholesale.saleMode) === 'refuse') {
            setLoading(false)
            setError(L(WHOLESALE_NOT_READY.en, WHOLESALE_NOT_READY.te))
            return
          }
          ;({ res, json } = await sendEdit(withoutWholesale(editPayload)))
        }
      } catch (e) {
        if (isFarmerSessionExpired(e)) return
        setLoading(false)
        setError(L('Network error — is the server running?', 'నెట్‌వర్క్ లోపం — సర్వర్ నడుస్తోందా?'))
        return
      }
      if (!res.ok) { setLoading(false); setError(json.error ?? L('Could not save changes', 'మార్పులు సేవ్ చేయలేకపోయాం')); return }
      // Quality fields are best-effort: their columns may not exist until
      // scripts/produce-quality-fields-migration.sql is applied, so they must
      // never block the core listing save. Written directly (client-side) here.
      const qualityPatch = {
        soil_ph: soilPh ? Number(soilPh) : null,
        pesticide_result: pesticide.trim() || null,
        how_we_grow: howWeGrow.trim() || null,
        category: category || null,
        image_urls: allImages.length ? allImages : null,
        video_url: normalizeUrl(videoUrl),
      }
      // Best-effort, through the owner-checked route (security fix).
      await farmerFetch('/api/farmer/update-listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId: editData.id, payload: qualityPatch }),
      }).catch(() => null)
      setLoading(false)
      // The server may have refreshed the sold-out flag based on the new
      // quantity (e.g. raising stock above 0 clears a stuck "Sold out").
      // Merge its resolved status so the card updates immediately.
      const resolved: Partial<ListingRow> = {
        ...editPayload,
        ...qualityPatch,
        ...(json.status ? { status: json.status } : {}),
      }
      setSaved(true)
      clearDraft(draftK)
      setTimeout(() => onPublished(resolved), 1200)
      return
    }

    // Insert mode: only include fields that have values
    const payload: Record<string, unknown> = {
      name: name.trim(),
      emoji,
      method: farmingMethod,
      unit,
      // Insert used to drop this entirely, so a farmer who picked "1/4" got a
      // listing that still sold whole units — the choice vanished silently and
      // only an Edit-and-save could ever set it. Forced to 1 on piece/bunch,
      // matching the edit path and the moderator's API.
      sale_step: resolveSaleStep(unit, saleStep),
    }
    if (variety.trim()) payload.variety = variety.trim()
    if (qty) payload.stock_qty = Number(qty)
    if (description.trim()) payload.description = description.trim()
    else payload.description = null
    if (brix) payload.brix = Number(brix)
    if (soc) payload.soil_organic_carbon = Number(soc)
    if (price1) { payload.price_tier_1_price = Number(price1); payload.price_tier_1_qty = Number(price1Qty) }
    if (price2) { payload.price_tier_2_price = Number(price2); payload.price_tier_2_qty = Number(price2Qty) }
    if (price3) { payload.price_tier_3_price = Number(price3); payload.price_tier_3_qty = Number(price2Qty) + 1 }
    payload.image_url = imageUrl
    payload.availability_from = availFrom || null
    payload.availability_to = availTo || null
    payload.harvest_frequency = harvestFreq || null
    payload.harvest_frequency_count = harvestFreqCount ? Number(harvestFreqCount) : null
    payload.harvest_date = harvestDateIso
    payload.shelf_life_days = shelfLifeVal
    payload.delivery_mode = deliveryMode
    if (isAggregator && sourceFarmerId) payload.source_farmer_id = sourceFarmerId
    Object.assign(payload, courierCols)
    // New produce: retail needs nothing (the column defaults to 'retail').
    Object.assign(payload, wholesaleColumnsToSend(wholesaleResult.columns, false))
    // A pack overrides the per-unit price/tiers/step set above.
    if (retailPacked) Object.assign(payload, packCols)

    // Added through the server (security fix, 2026-11-04): the owner comes
    // from the login, and the same rules as an edit apply — wholesale, grower,
    // selling lock. The route also keeps the old "publish without the sale
    // step on an un-migrated database" fallback.
    const insertPayload: Record<string, unknown> = { ...payload, status: 'available' }
    const createRes = await farmerFetch('/api/farmer/listings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: insertPayload }),
    }).catch(() => null)
    const created = createRes ? await createRes.json().catch(() => null) : null
    if (!createRes || !createRes.ok || !created?.listing) {
      setLoading(false)
      setError(sellingLockText(created?.error ?? L('Could not add the produce. Please try again.', 'ఉత్పత్తి చేర్చలేకపోయాం. మళ్లీ ప్రయత్నించండి.'), L))
      return
    }
    if (created.stepNotSaved) setStepNotSaved(true)
    const inserted = created.listing as { id: string }

    // Quality fields are best-effort (columns may not exist until the migration
    // scripts/produce-quality-fields-migration.sql runs) — never block the listing.
    if (inserted?.id) {
      await farmerFetch('/api/farmer/update-listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId: inserted.id, payload: {
          soil_ph: soilPh ? Number(soilPh) : null,
          pesticide_result: pesticide.trim() || null,
          how_we_grow: howWeGrow.trim() || null,
          category: category || null,
          image_urls: allImages.length ? allImages : null,
          video_url: normalizeUrl(videoUrl),
        } }),
      }).catch(() => null)
    }
    setLoading(false)

    setPublished(true)
    setPublishedSlug(farmerSlug)
    clearDraft(draftK)
    setTimeout(() => onPublished(), 2500)
  }

  if (published) {
    return (
      <div className="bg-green-50 border-2 border-green-200 rounded-2xl p-6 text-center space-y-3">
        <div className="text-4xl">✅</div>
        <p className="font-extrabold text-green-800 text-lg">{tx.publishedTitle}</p>
        <p className="text-green-700 text-sm">{tx.listingLive}</p>
        {stepNotSaved && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {L(
              'Saved — but "sell in multiples of" could not be stored on this server yet, so this harvest sells in whole units.',
              'సేవ్ అయింది — కానీ "ఎంత మోతాదులో అమ్మాలి" ఈ సర్వర్‌లో ఇంకా నిల్వ కాలేదు, కాబట్టి ఇది పూర్తి యూనిట్లలో అమ్ముడవుతుంది.',
            )}
          </p>
        )}

        <Link
          href={`/farmer/${publishedSlug}`}
          className="inline-block bg-green-700 text-white font-bold px-6 py-3 rounded-xl text-sm"
        >
          {tx.viewYourProfile} ↗
        </Link>
      </div>
    )
  }

  if (saved && isEdit) {
    return (
      <div className="bg-green-50 border-2 border-green-200 rounded-2xl p-6 text-center space-y-3">
        <div className="text-4xl">✅</div>
        <p className="font-extrabold text-green-800 text-lg">{tx.savedTitle}</p>
        {stepNotSaved && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {L(
              'Saved — but "sell in multiples of" could not be stored on this server yet, so this harvest sells in whole units.',
              'సేవ్ అయింది — కానీ "ఎంత మోతాదులో అమ్మాలి" ఈ సర్వర్‌లో ఇంకా నిల్వ కాలేదు, కాబట్టి ఇది పూర్తి యూనిట్లలో అమ్ముడవుతుంది.',
            )}
          </p>
        )}

      </div>
    )
  }

  // No overflow-hidden when the header is pinned: an overflow-hidden ancestor
  // becomes the sticky element's scroll container, and since it never scrolls
  // the header would simply never stick. The header carries the matching top
  // rounding instead, so the corners still read right.
  return (
    <div className={`bg-white rounded-2xl border border-gray-200 ${pinnedHeader ? '' : 'overflow-hidden'}`}>
      {/* Form header. The × is what a farmer reaches for to back out of an
          edit, so on the overlay it stays pinned at the top right for the whole
          form rather than scrolling away with the first field — on a 390px
          screen this form is several viewports tall, and a close control you
          have to scroll back up to find reads as no close control at all. The
          footer Cancel (added in eee717c) stays: same pairing, either end. */}
      <div className={`flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50 ${pinnedHeader ? 'sticky top-0 z-10 rounded-t-2xl' : ''}`}>
        <h3 className="font-extrabold text-gray-900 text-base">
          {isEdit ? tx.editProduceListing : tx.newProduceListing}
        </h3>
        <button
          onClick={close}
          aria-label={tx.cancel}
          className="flex-shrink-0 text-gray-400 text-2xl leading-none p-1"
        >
          ×
        </button>
      </div>

      <div ref={formTop} className="scroll-mt-20 p-4 space-y-5">
        <WizardProgress steps={steps} at={step} L={L} />

        {/* ── What are you selling? A picture grid fills name, icon, category,
            unit and freshness in one tap; or the farmer types the name. */}
        {step === 'what' && (
          <div className="space-y-5">
            {!isEdit && templateData && (
              <p className="rounded-xl bg-green-50 px-3 py-2 text-xs font-semibold text-green-800">
                📋 {L(`Copied from your "${templateData.name}". Check each screen and change what is different.`, `మీ "${templateData.name}" నుండి కాపీ చేశాం. ప్రతి స్క్రీన్ చూసి మారినవి మార్చండి.`)}
              </p>
            )}
            {!isEdit && !templateData && onCopy && copyRows.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-bold text-gray-800">📋 {L('Sell again? Copy from your produce', 'మళ్లీ అమ్ముతున్నారా? మీ ఉత్పత్తి నుండి కాపీ చేయండి')}</p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {copyRows.map((r) => (
                    <button key={r.id} type="button" onClick={() => onCopy(r)} className="flex flex-shrink-0 items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-3 py-2 text-xs font-bold text-green-800 active:bg-green-100">
                      <span>{r.emoji ?? '🌿'}</span>{r.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <ProducePicker selected={name} onPick={pickProduce} L={L} />
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-800">{L('Or type the name', 'లేదా పేరు టైప్ చేయండి')}</label>
              <input
                type="text"
                placeholder={tx.produceNamePlaceholder}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-base focus:border-green-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* ── Who grew it — aggregators only. */}
        {step === 'grower' && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">{L('Buyers trust an aggregator when they see who grew what they buy.', 'ఏ రైతు పండించారో చూసినప్పుడు కొనుగోలుదారులు నమ్ముతారు.')}</p>
            <SourceFarmerPicker
            sourceFarmers={sourceFarmers}
            noSourceFarmers={noSourceFarmers}
            value={sourceFarmerId}
            onChange={setSourceFarmerId}
            manageHref="/aggregator/farmers"
            addEndpoint="/api/aggregator/source-farmers"
            onAdded={addSourceFarmer}
          />
          </div>
        )}

        {/* ── Photo (required, decision 2026-12-16). */}
        {step === 'photo' && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">{L('Buyers trust real photos from your farm. Take one now, or pick from the gallery.', 'మీ పొలం నిజమైన ఫోటోలను కొనుగోలుదారులు నమ్ముతారు. ఇప్పుడే తీయండి లేదా గ్యాలరీ నుండి ఎంచుకోండి.')}</p>
            <PhotoPicker
              photos={photos}
              onChange={setPhotos}
              onError={setError}
              upload={(f) => uploadFarmImage(f, 'produce').then((r) => r.url)}
            />
          </div>
        )}

        {/* ── How do you want to sell: retail/wholesale, unit, packs, prices. */}
        {step === 'price' && (
          <div className="space-y-5">
        <SellHowFields
          wholesale={wholesale}
          onWholesale={setWholesale}
          unit={unit}
          onUnit={setUnit}
          unitOptions={UNIT_OPTIONS(L)}
          retail={retailSell}
          onRetail={onRetailSell}
          L={L}
          priceError={bothPriceErr ? L(bothPriceErr.en, bothPriceErr.te) : null}
          retailHint={
            priceHint && (priceHint.min_price != null || priceHint.max_price != null) && (
          <p className="text-[11px] text-green-700 bg-green-50 rounded-lg px-3 py-1.5">
            💡 Suggested for {name.trim()}:{' '}
            {priceHint.min_price != null && priceHint.max_price != null
              ? `₹${priceHint.min_price}–₹${priceHint.max_price}`
              : priceHint.min_price != null
                ? `₹${priceHint.min_price}+`
                : `up to ₹${priceHint.max_price}`}
            /{priceHint.unit}
          </p>
            )
          }
        />
          </div>
        )}

        {/* ── How much, and how long it stays fresh. */}
        {step === 'stock' && (
          <div className="space-y-5">
        {/* Quantity. The label used to read "Availability", which is what the
            availability block below actually answers — this box is stock. */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            {L('Quantity', 'పరిమాణం')}
          </label>
          <input
            type="number"
            placeholder={`Quantity (${unit})`}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
          />
        </div>

        {/* Shelf life (required) for this listing. Harvest date & time is set
            per-pick in the harvests model (HarvestManager below), not here. */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            {L('How many days does it stay fresh?', 'ఎన్ని రోజులు తాజాగా ఉంటుంది?')} <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            required
            placeholder={L('e.g. 5', 'ఉదా. 5')}
            value={shelfLifeDays}
            onChange={(e) => setShelfLifeDays(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
          />
        </div>

        {/* Harvest timings — log/edit individual harvests (each a sellable pick
            with its own date, shelf life and qty). Only when editing an existing
            produce, since a harvest needs a saved produce to attach to. */}
        {isEdit && editData && (
          <HarvestManager
            listingId={editData.id}
            farmerId={farmerId}
            unit={unit}
            produceShelfLife={shelfLifeDays ? parseInt(shelfLifeDays, 10) : null}
            sourceFarmerId={editData.source_farmer_id ?? null}
          />
        )}
          </div>
        )}

        {/* ── Delivery. */}
        {step === 'delivery' && (
          <div className="space-y-5">
        {/* Delivery (client card 2026-11-10): method → pickup points (the
            profile's, edited here) and/or courier: Local or Cargo, who pays. */}
        <DeliveryFields
          mode={deliveryMode}
          onMode={setDeliveryMode}
          courier={courier}
          onCourier={setCourier}
          L={L}
          pickup={<PickupPointsEditor L={L} />}
          settings={courier.courierType ? (
            <DeliverySettingsSummary endpoint="/api/farmer/delivery-settings" fetcher={farmerFetch} courierType={courier.courierType} L={L} onSettings={setDeliverySettings} />
          ) : null}
        />
          </div>
        )}

        {/* ── Optional details, one screen of "+ Add" cards; Skip goes on. */}
        {step === 'extras' && (
          <div className="space-y-3">
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              💡 {L('Produce with a story and how you grow it sells more. Add what you like, or skip.', 'కథ, పండించే విధానం ఉన్న ఉత్పత్తి ఎక్కువ అమ్ముడవుతుంది. కావలసినవి చేర్చండి, లేదా దాటవేయండి.')}
            </p>
            <ExtraCard icon="🌱" title={tx.farmingMethodLabel} summary={farmingMethod ? ({ natural: tx.methodNatural, organic: tx.methodOrganic, low_chemical: tx.methodLowChemical, chemical: tx.methodChemical } as Record<string, string>)[farmingMethod] ?? farmingMethod : null} L={L}>
        {/* Farming method */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            {tx.farmingMethodLabel}
          </label>
          <select
            value={farmingMethod}
            onChange={(e) => setFarmingMethod(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
          >
            <option value="natural">{tx.methodNatural}</option>
            <option value="organic">{tx.methodOrganic}</option>
            <option value="low_chemical">{tx.methodLowChemical}</option>
            <option value="chemical">{tx.methodChemical}</option>
          </select>
        </div>
            </ExtraCard>
            <ExtraCard icon="🏷️" title={L('Variety', 'రకం')} summary={variety.trim() || null} L={L}>
              <input
                type="text"
                placeholder={tx.varietyPlaceholder}
                value={variety}
                onChange={(e) => setVariety(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
              />
            </ExtraCard>
            <ExtraCard icon="📖" title={L('Your story and video', 'మీ కథ, వీడియో')} summary={description.trim() || videoUrl.trim() || null} L={L}>
        {/* Description */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              {tx.description}
            </label>
            <textarea
              placeholder={tx.descriptionPlaceholder}
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 500))}
              rows={3}
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm resize-none focus:border-green-500 focus:outline-none"
            />
            <p className="text-right text-xs text-gray-400">{description.length}/500</p>
          </div>

          {/* Video link — a link, not an upload. Farmers already post clips to
              YouTube/Instagram/WhatsApp status; asking them to upload video over
              rural 4G would just mean nobody uses it. Buyers get a "Watch video"
              link on the produce page. */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              {L('Video link (optional)', 'వీడియో లింక్')}
            </label>
            <input
              type="url"
              inputMode="url"
              placeholder="https://youtube.com/..."
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value.slice(0, 500))}
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
            />
            {videoUrl.trim() && !isLikelyUrl(videoUrl) && (
              <p className="text-xs text-amber-700">
                {L('That does not look like a link. Paste the full address, starting with https://', 'ఇది లింక్‌లా లేదు. https:// తో మొదలయ్యే పూర్తి చిరునామా ఇవ్వండి.')}
              </p>
            )}
          </div>
            </ExtraCard>
            <ExtraCard icon="🔬" title={L('Quality details', 'నాణ్యత వివరాలు')} summary={[brix && `BRIX ${brix}`, soc && `SOC ${soc}%`, soilPh && `pH ${soilPh}`, pesticide.trim()].filter(Boolean).join(' · ') || null} L={L}>
        {/* Quality params */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              {tx.qualityParams}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-xs text-gray-500 mb-1">{L('BRIX reading', 'BRIX రీడింగ్')}</p>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 8.5"
                  value={brix}
                  onChange={(e) => setBrix(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-1">{L('Soil Organic Carbon %', 'నేల సేంద్రియ కార్బన్ %')}</p>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 2.1"
                  value={soc}
                  onChange={(e) => setSoc(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-1">{L('Soil pH', 'నేల pH')}</p>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 6.8"
                  value={soilPh}
                  onChange={(e) => setSoilPh(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-1">{L('Chemicals / pesticide', 'రసాయనాలు / పురుగుమందు')}</p>
                <input
                  type="text"
                  placeholder={L('e.g. None / Lab tested', 'ఉదా. ఏదీ లేదు')}
                  value={pesticide}
                  onChange={(e) => setPesticide(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
            </div>
          </div>
            </ExtraCard>
            <ExtraCard icon="📅" title={L('When and how often you harvest', 'ఎప్పుడు, ఎంత తరచుగా కోస్తారు')} summary={[availFrom && availTo ? `${availFrom} → ${availTo}` : availFrom || availTo, harvestFreq].filter(Boolean).join(' · ') || null} L={L}>
        {/* Availability window + harvesting cadence. When the current harvest
            runs out the shop no longer says "sold out" — it offers to wait for
            the next pick, and these are what let it name a date. */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            {tx.availability}
          </label>
          <p className="text-[11px] text-gray-500 leading-snug">
            {L(
              'When you can supply this, and how often you harvest it. Buyers see the next harvest date when the current one runs out.',
              'మీరు దీన్ని ఎప్పుడు సరఫరా చేయగలరు, ఎంత తరచుగా కోస్తారు. ప్రస్తుత కోత అయిపోయినప్పుడు కొనుగోలుదారులకు తదుపరి కోత తేదీ కనిపిస్తుంది.',
            )}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="block text-[11px] font-semibold text-gray-500 mb-1">
                {L('From', 'నుండి')}
              </span>
              <input
                type="date"
                value={availFrom}
                onChange={(e) => setAvailFrom(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm focus:border-green-500 focus:outline-none"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold text-gray-500 mb-1">
                {L('To', 'వరకు')}
              </span>
              <input
                type="date"
                value={availTo}
                min={availFrom || undefined}
                onChange={(e) => setAvailTo(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm focus:border-green-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="block text-[11px] font-semibold text-gray-500 mb-1">
                {L('Harvesting frequency', 'కోత ఎంత తరచుగా')}
              </span>
              <select
                value={harvestFreq}
                onChange={(e) => setHarvestFreq(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
              >
                <option value="">{L('Not set', 'పెట్టలేదు')}</option>
                <option value="daily">{L('Daily', 'ప్రతి రోజు')}</option>
                <option value="weekly">{L('Weekly', 'ప్రతి వారం')}</option>
                <option value="monthly">{L('Monthly', 'ప్రతి నెల')}</option>
              </select>
            </div>
            {/* Times per cycle — "weekly, 2 times" is picked twice a week. Only
                worth asking once a cadence is chosen. */}
            {harvestFreq && (
              <div>
                <span className="block text-[11px] font-semibold text-gray-500 mb-1">
                  {L('Times', 'సార్లు')}
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder="1"
                  value={harvestFreqCount}
                  onChange={(e) => setHarvestFreqCount(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm focus:border-green-500 focus:outline-none"
                />
              </div>
            )}
          </div>
          {nextPickPreview && (
            <p className="text-[11px] text-green-700 font-semibold">
              {L('Next harvest would show as', 'తదుపరి కోత ఇలా కనిపిస్తుంది')}: {nextPickPreview}
            </p>
          )}
        </div>
            </ExtraCard>
            <ExtraCard icon="🗂️" title={L('Category', 'వర్గం')} summary={category || null} L={L}>
        {/* Category (#9) — drives the consumer Vegetables/Fruits/Grains/Leafy filter */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            {L('Category', 'వర్గం')}
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
          >
            <option value="">{L('Select a category…', 'వర్గాన్ని ఎంచుకోండి…')}</option>
            <option value="vegetables">{L('Vegetables', 'కూరగాయలు')}</option>
            <option value="fruits">{L('Fruits', 'పళ్ళు')}</option>
            <option value="grains">{L('Grains & Pulses', 'ధాన్యాలు')}</option>
            <option value="oils">{L('Oils & Ghee', 'నూనె, నెయ్యి')}</option>
            <option value="leafy">{L('Leafy Greens', 'ఆకు కూరలు')}</option>
            <option value="spices">{L('Spices', 'మసాలాలు')}</option>
            <option value="other">{L('Other', 'ఇతర')}</option>
          </select>
        </div>
            </ExtraCard>
            <ExtraCard icon={emoji} title={L('Icon (shown when there is no photo)', 'ఐకాన్ (ఫోటో లేనప్పుడు)')} summary={emoji} L={L}>
        {/* Emoji picker */}
        <div>
          <p className="text-xs font-semibold text-gray-600 mb-2">{tx.pickIcon}</p>
          <div className="flex flex-wrap gap-2">
            {EMOJI_OPTIONS.map((e) => (
              <button
                key={e}
                onClick={() => setEmoji(e)}
                className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center transition-all ${
                  emoji === e ? 'bg-green-100 ring-2 ring-green-500' : 'bg-gray-50'
                }`}
              >
                {e}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 mt-1.5">
            {L('📦 = Other — pick this for any harvest without its own icon', '📦 = ఇతర — ప్రత్యేక ఐకాన్ లేని ఏ కోతకైనా దీన్ని ఎంచుకోండి')}
          </p>
        </div>
            </ExtraCard>
          </div>
        )}

        {/* ── Check and publish: the buyer's card, then every answer; a tap
            opens that screen. */}
        {step === 'review' && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">{L('This is how buyers will see it.', 'కొనుగోలుదారులకు ఇలా కనిపిస్తుంది.')}</p>
            <div className="mx-auto w-[179px]">
              <PreviewCardView data={previewData} qty={previewQty} setQty={setPreviewQty} />
            </div>
            <button type="button" onClick={() => setPreview(true)} className="w-full text-sm font-bold text-green-700 underline">
              {L('See the full page buyers will see', 'కొనుగోలుదారులకు కనిపించే పూర్తి పేజీ చూడండి')}
            </button>
            <div className="rounded-xl border border-gray-200 px-3">
              <ReviewRow L={L} label={L('Produce', 'ఉత్పత్తి')} value={name.trim() ? `${emoji} ${name.trim()}${variety.trim() ? ` (${variety.trim()})` : ''}` : L('Not set', 'పెట్టలేదు')} missing={!!stepError('what')} onEdit={() => goTo('what')} />
              {isAggregator && (
                <ReviewRow L={L} label={L('Grown by', 'పండించినవారు')} value={sourceFarmers.find((f) => f.id === sourceFarmerId)?.name ?? L('Not chosen', 'ఎంచుకోలేదు')} missing={!!stepError('grower')} onEdit={() => goTo('grower')} />
              )}
              <ReviewRow L={L} label={L('Photos', 'ఫోటోలు')} value={photos.length ? L(`${photos.length} photo${photos.length > 1 ? 's' : ''}`, `${photos.length} ఫోటో`) : L('No photo', 'ఫోటో లేదు')} missing={!!stepError('photo')} onEdit={() => goTo('photo')} />
              <ReviewRow L={L} label={L('Price', 'ధర')} value={stepError('price') ? L('Not finished', 'పూర్తి కాలేదు') : `${L(SALE_MODE_LABELS[wholesale.saleMode].en, SALE_MODE_LABELS[wholesale.saleMode].te)}${offersRetail(wholesale.saleMode) && !retailPacked && price1 ? ` · ₹${price1}/${unit}` : ''}`} missing={!!stepError('price')} onEdit={() => goTo('price')} />
              <ReviewRow L={L} label={L('Quantity', 'పరిమాణం')} value={`${qty ? `${qty} ${unit}` : '—'} · ${shelfLifeDays ? L(`fresh ${shelfLifeDays} days`, `${shelfLifeDays} రోజులు తాజా`) : L('freshness not set', 'తాజా రోజులు లేవు')}`} missing={!!stepError('stock')} onEdit={() => goTo('stock')} />
              <ReviewRow L={L} label={L('Delivery', 'డెలివరీ')} value={deliveryMode ? ({ pickup: L('Pickup only', 'పికప్ మాత్రమే'), courier: L('I will deliver', 'నేను డెలివరీ చేస్తా'), both: L('Pickup and delivery', 'పికప్, డెలివరీ') } as Record<DeliveryMode, string>)[deliveryMode] : L('Not chosen', 'ఎంచుకోలేదు')} missing={!!stepError('delivery')} onEdit={() => goTo('delivery')} />
              <ReviewRow L={L} label={L('Extra details', 'అదనపు వివరాలు')} value={L(`${[variety.trim(), description.trim() || videoUrl.trim(), brix || soc || pesticide.trim(), availFrom || harvestFreq].filter(Boolean).length} added`, `${[variety.trim(), description.trim() || videoUrl.trim(), brix || soc || pesticide.trim(), availFrom || harvestFreq].filter(Boolean).length} చేర్చారు`)} onEdit={() => goTo('extras')} />
            </div>
          </div>
        )}

        {/* Errors sit right above the buttons, on the screen they belong to. */}
        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-xl px-4 py-3">{error}</p>
        )}

        {/* Back / Next — Publish on the last screen; Skip on the optional one. */}
        <WizardNav
          L={L}
          busy={loading}
          onBack={goBack ? () => goTo(goBack) : null}
          onNext={step === 'review' ? handlePublish : goNext}
          nextLabel={
            step === 'review'
              ? (loading ? (isEdit ? tx.saving : tx.publishing) : (isEdit ? tx.saveChanges : tx.publish))
              : step === 'extras'
                ? L('Next: Check ›', 'తర్వాత: చూడండి ›')
                : L('Next ›', 'తర్వాత ›')
          }
        />
        {step === 'extras' && (
          <button type="button" onClick={() => goTo('review')} className="w-full py-2 text-sm font-bold text-gray-500">
            {L('Skip — add these later', 'దాటవేయండి — తర్వాత చేర్చవచ్చు')}
          </button>
        )}

        {/* Cancel, quiet, on its own row; disabled mid-save. */}
        <button
          onClick={close}
          disabled={loading}
          className="w-full text-gray-500 font-semibold py-3 rounded-xl text-sm active:bg-gray-50 disabled:opacity-50"
        >
          {tx.cancel}
        </button>
      </div>

      {/* Preview modal */}
      {preview && (
        <PreviewModal data={previewData} onClose={() => setPreview(false)} />
      )}
    </div>
  )
}

/* ─── Preview modal ─────────────────────────────────────────── */
// Two previews, because a listing has two faces and the farmer's photo and
// price have to survive both: the CARD as it sits in the buyer's grid
// (src/app/consumer/page.tsx → ProduceCard), and the PAGE that opens when the
// card is tapped (src/app/consumer/produce/[id]/page.tsx). The card opens
// first — it is what a buyer sees before deciding to tap at all. Both mirror
// that file's markup; when one changes, change the other.
//
// Deliberately left out of both: reviews, the harvest clock, the freshness
// countdown, the distance line and Share. They come from rows an unpublished
// listing cannot have (or from the buyer's own location), and a preview that
// invents them stops being a preview.
// The card's method pill is a solid colour, unlike the page's — matching
// METHOD_PILL / METHOD_SHORT on the buyer's grid, Telugu included: the pill
// sits in a 390px grid column's corner, where the long Telugu word would wrap.
const PREVIEW_CARD_METHOD: Record<string, { en: string; te: string; pill: string }> = {
  natural:      { en: 'Natural',  te: 'సహజం',     pill: 'bg-green-600 text-white' },
  organic:      { en: 'Organic',  te: 'సేంద్రీయ',   pill: 'bg-blue-600 text-white' },
  low_chemical: { en: 'Semi-org', te: 'సెమీ',      pill: 'bg-amber-500 text-white' },
  chemical:     { en: 'Chemical', te: 'రసాయన',    pill: 'bg-red-500 text-white' },
}
// Emoji-tile tint, as PRODUCE_BG on the grid — only ever seen with no photo.
const PREVIEW_PRODUCE_BG: Record<string, string> = {
  '🍌': '#fff8e1', '🥭': '#fff8e1', '🍓': '#fff8e1', '🥥': '#fff8e1', '🍇': '#fff8e1', '🍋': '#fff8e1',
  '🍅': '#fce4ec', '🍆': '#fce4ec', '🫑': '#fce4ec', '🥕': '#fce4ec', '🌽': '#fce4ec', '🧅': '#fce4ec', '🧄': '#fce4ec',
  '🥬': '#e8f5e9', '🥦': '#e8f5e9', '🌿': '#e8f5e9', '🫒': '#e8f5e9',
}
const PREVIEW_CATEGORY_LABEL: Record<string, string> = {
  vegetables: 'Vegetables', fruits: 'Fruits', grains: 'Grains & Pulses', leafy: 'Leafy Greens',
  spices: 'Spices', other: 'Other',
}

function PreviewModal({ data, onClose }: { data: PreviewData; onClose: () => void }) {
  const { tx, L } = useLang()
  // Phone Back returns to the form with everything still filled in — it used
  // to leave the dashboard and lose the new produce (2026-11-05).
  useBackToClose(true, onClose)
  const [tab, setTab] = useState<'card' | 'page'>('card')

  // The quantity is held here, not in either view, so switching tabs doesn't
  // reset what the farmer just stepped up. Local state only — nothing is
  // written to a cart.
  const [qty, setQty] = useState<number | null>(null)

  const tabClass = (active: boolean) =>
    `flex-1 py-2 rounded-lg text-sm font-bold ${active ? 'bg-white text-green-800 shadow-sm' : 'text-gray-500'}`

  return (
    <div className="fixed inset-0 bg-black/60 z-[80] flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-gray-50 w-full max-w-lg h-[94vh] sm:h-[88vh] rounded-t-2xl sm:rounded-2xl overflow-hidden flex flex-col">
        {/* Preview chrome — NOT part of what the buyer sees. Labelled so a
            farmer can never mistake the mock for the live listing. */}
        <div className="bg-white border-b border-gray-200 shrink-0">
          <div className="flex items-center justify-between px-4 py-2.5">
            <button type="button" onClick={onClose} className="min-h-[44px] -my-2 text-sm font-bold text-green-700">
              ← {L('Back to edit', 'సవరణకు తిరిగి')}
            </button>
            <p className="font-bold text-gray-800 text-sm">👁 {tx.previewHeading}</p>
          </div>
          {/* Card ↔ Page. Two buttons abreast, thumb-sized, because this is the
              one control on the sheet a farmer is meant to tap twice. */}
          <div className="flex gap-1 mx-4 mb-2.5 bg-gray-100 rounded-xl p-1">
            <button onClick={() => setTab('card')} className={tabClass(tab === 'card')}>
              🖼 {tx.previewTabCard}
            </button>
            <button onClick={() => setTab('page')} className={tabClass(tab === 'page')}>
              📄 {tx.previewTabPage}
            </button>
          </div>
        </div>

        {tab === 'card' ? (
          <PreviewCardView data={data} qty={qty} setQty={setQty} />
        ) : (
          <PreviewPageView data={data} qty={qty} setQty={setQty} />
        )}
      </div>
    </div>
  )
}

type PreviewViewProps = {
  data: PreviewData
  qty: number | null
  setQty: (n: number | null) => void
}

/* The buyer's grid tile, at the width it actually gets: a 390px phone runs
   grid-cols-2 with a 12px gutter and an 8px gap, so the column is ~179px.
   Showing it any wider would preview a card nobody sees — the whole question
   this view answers is whether the name and price survive that column. */
function PreviewCardView({ data, qty, setQty }: PreviewViewProps) {
  const { tx, L, lang } = useLang()
  const unitLabel = localizeUnit(data.unit, lang) || data.unit
  const stock = previewNum(data.stock)
  const priceNum = previewNum(data.price)
  const { soldOut, atMax } = previewAvailability(stock, qty)
  const method = PREVIEW_CARD_METHOD[data.method] ?? PREVIEW_CARD_METHOD.natural
  const bg = PREVIEW_PRODUCE_BG[data.emoji] ?? '#f5f5f5'

  // Swipe gallery, as on the buyer's card.
  const [activeImg, setActiveImg] = useState(0)
  const galleryRef = useRef<HTMLDivElement>(null)
  const onGalleryScroll = () => {
    const el = galleryRef.current
    if (!el) return
    setActiveImg(Math.round(el.scrollLeft / el.clientWidth))
  }

  return (
    <>
      {/* The grid's own grey backdrop, so the white tile reads as a tile. */}
      <div className="flex-1 overflow-y-auto bg-gray-100 p-4 flex justify-center items-start">
        <div className="bg-white rounded-xl overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.08)] flex flex-col w-[179px]">
          {/* Image — fixed 160px, method pill top-right, dots bottom-centre.
              Sold out desaturates the photo and lays a ribbon over it. A plain
              <img>: a just-picked file is a blob: URL, which next/image cannot
              optimise. */}
          <div className={`relative h-40 w-full flex-shrink-0 ${soldOut ? 'grayscale opacity-60' : ''}`}>
            {data.images.length ? (
              <div
                ref={galleryRef}
                onScroll={onGalleryScroll}
                className="flex h-full w-full overflow-x-auto snap-x snap-mandatory scrollbar-hide"
              >
                {data.images.map((url) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={url} src={url} alt="" className="snap-center shrink-0 w-full h-40 object-cover" />
                ))}
              </div>
            ) : (
              <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: bg }}>
                <span className="text-5xl">{data.emoji}</span>
              </div>
            )}
            <span className={`absolute top-2 right-2 ${method.pill} text-[10px] font-bold rounded-full px-1.5 py-0.5 shadow-sm`}>
              {L(method.en, method.te)}
            </span>
            {soldOut && (
              <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-black/55 text-white text-[11px] font-black tracking-widest text-center py-1 pointer-events-none">
                {L('SOLD OUT', 'అయిపోయింది')}
              </span>
            )}
            {data.images.length > 1 && (
              <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5 pointer-events-none">
                {data.images.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-all ${i === activeImg ? 'w-4 bg-white' : 'w-1.5 bg-white/60'}`} />
                ))}
              </div>
            )}
          </div>

          <div className="p-3 flex flex-col flex-1 min-w-0">
            {/* Name + variety — one line each, ellipsis on overflow. This is
                where a long harvest name gets cut, and seeing the cut is the
                point of the card preview. */}
            <h3 className="font-bold text-[15px] leading-[1.2] text-gray-900 truncate">
              {localizeName(data.name, lang)}
            </h3>
            {data.variety && (
              <p className="text-[12px] text-[#666] truncate mt-0.5">{localizeName(data.variety, lang)}</p>
            )}

            {data.isAggregator && (
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 rounded-full px-2 py-0.5">
                  🤝 {L('Aggregator', 'సమీకరణదారు')}
                </span>
              </div>
            )}

            {data.farmerName && (
              <div className="flex items-center justify-between gap-1.5 mt-1">
                <p className="text-[11px] text-[#666] truncate min-w-0">
                  {data.isAggregator ? '🤝' : '👨‍🌾'} {data.farmerName}{data.farmerVillage ? ` · ${data.farmerVillage}` : ''}
                </p>
                <span className="flex-shrink-0 text-[11px] font-semibold text-[#1a5c2a] whitespace-nowrap">
                  {tx.viewProfile} ›
                </span>
              </div>
            )}

            <div className="mt-1.5">
              <span className="font-extrabold text-[18px] text-[#1a5c2a]">
                {priceNum != null ? `₹${data.price}` : '—'}
                <span className="text-[12px] font-medium text-[#666]">/{unitLabel}</span>
              </span>
            </div>

            {stock != null && (
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span className={`text-[11px] font-medium rounded-full px-2 py-0.5 ${soldOut ? 'bg-red-50 text-red-600' : 'bg-[#f5f5f5] text-[#666]'}`}>
                  {soldOut
                    ? L('Sold out', 'అయిపోయింది')
                    : `${formatQty(stock)} ${unitLabel} ${L('left', 'మిగిలింది')}`}
                </span>
              </div>
            )}

            {/* CTA — pinned to the bottom, fixed 40px. Live, like the page's
                bar: the sale step is the one field on the form whose effect is
                invisible until someone taps "+". */}
            <div className="mt-auto pt-2.5">
              {soldOut ? (
                <button disabled className="w-full h-10 bg-gray-200 text-gray-500 font-bold rounded-xl text-sm cursor-not-allowed">
                  {L('Sold out', 'అయిపోయింది')}
                </button>
              ) : qty == null ? (
                <button
                  onClick={() => setQty(data.step)}
                  className="w-full h-10 bg-[#1a5c2a] active:opacity-90 text-white font-bold rounded-xl text-sm whitespace-nowrap"
                >
                  {L('+ Add', 'చేర్చు')}
                </button>
              ) : (
                <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-xl h-10 px-2">
                  <button
                    onClick={() => {
                      const next = stepDown(qty, data.step)
                      setQty(next < data.step ? null : next)
                    }}
                    className="w-7 h-7 rounded-lg bg-white border border-green-300 text-green-800 text-lg font-bold leading-none"
                    aria-label={L('Decrease', 'తగ్గించు')}
                  >
                    −
                  </button>
                  <span className="font-extrabold text-green-900 text-sm truncate px-1">{formatQty(qty)} {unitLabel}</span>
                  <button
                    onClick={() => setQty(stepUp(qty, data.step, stock))}
                    disabled={atMax}
                    className={`w-7 h-7 rounded-lg text-lg font-bold leading-none ${atMax ? 'bg-gray-200 text-gray-400' : 'bg-green-700 text-white'}`}
                    aria-label={L('Increase', 'పెంచు')}
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white border-t border-gray-200 px-4 py-3 shrink-0">
        <p className="text-[11px] text-gray-400 text-center">{tx.previewFooterCard}</p>
      </div>
    </>
  )
}

/* The page the card opens onto. */
function PreviewPageView({ data, qty, setQty }: PreviewViewProps) {
  const { tx, L, lang } = useLang()
  const unitLabel = localizeUnit(data.unit, lang) || data.unit
  const methodShort = methodLabel(data.method, lang)
  const stock = previewNum(data.stock)
  const priceNum = previewNum(data.price)
  const video = normalizeUrl(data.videoUrl)

  // Swipe gallery, as on the buyer's page.
  const [activeImg, setActiveImg] = useState(0)
  const galleryRef = useRef<HTMLDivElement>(null)
  const onGalleryScroll = () => {
    const el = galleryRef.current
    if (!el) return
    setActiveImg(Math.round(el.scrollLeft / el.clientWidth))
  }

  const { soldOut, atMax } = previewAvailability(stock, qty)

  // The same "buy more, save more" table the buyer's page builds.
  const rows = previewTiers(data)
  const row = (kind: PreviewTier['kind']) => rows.find((t) => t.kind === kind)
  const tiers = buyMoreTiers({
    price_tier_1_qty: row('base')?.qty, price_tier_1_price: row('base')?.price,
    price_tier_2_qty: row('mid')?.qty, price_tier_2_price: row('mid')?.price,
    price_tier_3_price: row('bulk')?.price,
  }, unitLabel, L)

  return (
    <>
      <div className="flex-1 overflow-y-auto">
        {/* The buyer's green header. Flat and non-interactive: this is a
            picture of the page, and a Back link inside a modal goes nowhere. */}
        <div className="bg-green-900 px-4 py-3 flex items-center justify-between">
          <span className="text-green-200 text-sm font-semibold">{L('← Back', '← తిరిగి')}</span>
          <div className="flex items-center gap-3">
            <span className="text-white text-sm font-semibold">↗ {L('Share', 'షేర్')}</span>
            <div className="flex items-center bg-white/10 rounded-full p-0.5 text-xs font-bold">
              <span className={`px-3 py-1 rounded-full ${lang === 'en' ? 'bg-white text-green-800' : 'text-white/80'}`}>EN</span>
              <span className={`px-3 py-1 rounded-full ${lang === 'te' ? 'bg-white text-green-800' : 'text-white/80'}`}>తె</span>
            </div>
          </div>
        </div>

        {/* Gallery. A plain <img>: a just-picked file is a blob: URL, which
            next/image cannot optimise. */}
        <div className="relative bg-white">
          {data.images.length ? (
            <>
              <div
                ref={galleryRef}
                onScroll={onGalleryScroll}
                className="flex w-full overflow-x-auto snap-x snap-mandatory scrollbar-hide"
              >
                {data.images.map((url) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={url} src={url} alt="" className="snap-center shrink-0 w-full h-72 object-cover" />
                ))}
              </div>
              {data.images.length > 1 && (
                <div className="absolute bottom-7 left-0 right-0 flex justify-center gap-1.5 pointer-events-none drop-shadow">
                  {data.images.map((_, i) => (
                    <span key={i} className={`h-1.5 rounded-full transition-all ${i === activeImg ? 'w-4 bg-white' : 'w-1.5 bg-white/70'}`} />
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="w-full h-72 bg-green-50 flex items-center justify-center text-7xl">{data.emoji}</div>
          )}
          <span className="absolute top-3 right-3 bg-green-700 text-white text-[11px] font-bold rounded-full px-2 py-1 shadow">
            {methodShort}
          </span>
        </div>

        <div className="px-4 -mt-4 relative space-y-3 pb-4">
          {/* Name + price card */}
          <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
            <h1 className="text-xl font-extrabold text-gray-900 leading-tight">{localizeName(data.name, lang)}</h1>
            {data.variety && <p className="text-sm text-gray-500 mt-0.5">{localizeName(data.variety, lang)}</p>}

            <div className="mt-3">
              <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">
                🧑‍🌾 {L('Farmer Price', 'రైతు ధర')}
              </p>
              <div className="mt-0.5 flex items-baseline gap-1">
                <span className="text-3xl font-extrabold text-green-800">
                  {priceNum != null ? `₹${data.price}` : '—'}
                </span>
                <span className="text-sm text-gray-500">/{unitLabel}</span>
              </div>
            </div>

            {stock != null && (
              <p className={`text-xs font-semibold mt-1 ${soldOut ? 'text-red-600' : 'text-gray-500'}`}>
                {soldOut ? L('Sold out', 'అయిపోయింది') : `${formatQty(stock)} ${unitLabel} ${L('left', 'మిగిలి ఉంది')}`}
              </p>
            )}

            {tiers.length > 1 && (
              <div className="mt-3 border-t border-gray-100 pt-3">
                <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide mb-1.5">{L('Buy more, save more', 'ఎక్కువ కొంటే తక్కువ ధర')}</p>
                <div className="flex flex-wrap gap-2">
                  {tiers.map((t) => (
                    <div key={t.label} className="bg-green-50 rounded-lg px-2.5 py-1.5">
                      <p className="text-xs font-bold text-green-900">₹{t.price}<span className="font-medium text-gray-500">/{unitLabel}</span></p>
                      <p className="text-[10px] text-gray-500">{t.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Seller card */}
          {data.farmerName && (
            <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm flex items-center justify-between">
              <div className="min-w-0">
                {data.isAggregator && (
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">{L('Sold by', 'అమ్మేవారు')}</p>
                )}
                <p className="text-sm font-bold text-gray-900 truncate">
                  {data.isAggregator ? '🤝' : '👨‍🌾'} {data.farmerName}
                </p>
                {data.farmerVillage && <p className="text-xs text-gray-500 truncate">{data.farmerVillage}</p>}
                {data.isAggregator && (
                  <p className="text-[11px] text-gray-500 leading-snug mt-1">
                    {L(
                      'An aggregator. Each harvest names the farmer who grew it.',
                      'ఒక సమీకరణదారు. ప్రతి కోతలో దానిని పండించిన రైతు పేరు ఉంటుంది.',
                    )}
                  </p>
                )}
              </div>
              <span className="text-green-700 text-sm font-semibold whitespace-nowrap">{L('View profile', 'ప్రొఫైల్ చూడండి')} ›</span>
            </div>
          )}

          {/* Quality / details */}
          <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm space-y-3">
            <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">{L('Details', 'వివరాలు')}</p>
            <div className="flex flex-wrap gap-1.5">
              <span className="bg-green-100 text-green-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">{methodShort}</span>
              {data.category && PREVIEW_CATEGORY_LABEL[data.category] && (
                <span className="bg-gray-100 text-gray-700 text-[11px] font-semibold px-2 py-0.5 rounded-full">{PREVIEW_CATEGORY_LABEL[data.category]}</span>
              )}
              {data.pesticide && (
                <span className="bg-blue-100 text-blue-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">{data.pesticide}</span>
              )}
              {data.soilPh && (
                <span className="bg-purple-100 text-purple-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">pH {data.soilPh}</span>
              )}
              {data.brix && (
                <span className="bg-amber-100 text-amber-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">BRIX {data.brix}</span>
              )}
            </div>

            {data.howWeGrow && (
              <div>
                <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">🌱 {L('How we grow', 'మేము ఎలా పండిస్తాము')}</p>
                <p className="text-sm text-gray-600 leading-snug whitespace-pre-line mt-0.5">{data.howWeGrow}</p>
              </div>
            )}

            {video && (
              <div>
                <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">🎥 {L('Video', 'వీడియో')}</p>
                <p className="inline-flex items-center gap-1.5 mt-1 text-sm font-semibold text-green-700 underline">
                  {L('Watch video', 'వీడియో చూడండి')}
                  {linkHost(data.videoUrl) && (
                    <span className="text-xs text-gray-500 no-underline">({linkHost(data.videoUrl)})</span>
                  )}
                </p>
              </div>
            )}

            {data.description && (
              <div>
                <p className="text-[11px] font-bold text-green-700 uppercase tracking-wide">{L('Description', 'వివరణ')}</p>
                <p className="text-sm text-gray-600 leading-snug whitespace-pre-line mt-0.5">{data.description}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* The buyer's sticky bar. Tapping it really does step the quantity —
          that is the only way to SEE what the sale step does. */}
      <div className="bg-white border-t border-gray-200 px-4 py-3 shrink-0">
        {soldOut ? (
          <button disabled className="w-full h-12 bg-gray-200 text-gray-500 font-bold rounded-xl cursor-not-allowed">
            {L('Sold out', 'అయిపోయింది')}
          </button>
        ) : qty == null ? (
          <button
            onClick={() => setQty(data.step)}
            className="w-full h-12 bg-green-800 active:opacity-90 text-white font-bold rounded-xl"
          >
            {L('+ Add to cart', '+ కార్ట్‌లో చేర్చు')}
          </button>
        ) : (
          <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-xl h-12 px-3">
            <button
              onClick={() => {
                const next = stepDown(qty, data.step)
                setQty(next < data.step ? null : next)
              }}
              className="w-9 h-9 rounded-lg bg-white border border-green-300 text-green-800 text-xl font-bold"
              aria-label={L('Decrease', 'తగ్గించు')}
            >
              −
            </button>
            <span className="font-extrabold text-green-900 text-base">{formatQty(qty)} {unitLabel}</span>
            <button
              onClick={() => setQty(stepUp(qty, data.step, stock))}
              disabled={atMax}
              className={`w-9 h-9 rounded-lg text-xl font-bold ${atMax ? 'bg-gray-200 text-gray-400' : 'bg-green-700 text-white'}`}
              aria-label={L('Increase', 'పెంచు')}
            >
              +
            </button>
          </div>
        )}
        <p className="text-[11px] text-gray-400 text-center mt-2">{tx.previewFooter}</p>
      </div>
    </>
  )
}

/* ─── Manage listings modal ────────────────────────────────── */
function ManageListingsModal({
  farmerId,
  farmerSlug = '',
  farmerRegion = '',
  farmerName = '',
  farmerVillage = '',
  defaultMethod,
  farmerSoilPh = null,
  initialEditId = null,
  onClose,
  onChanged,
}: {
  farmerId: string
  farmerSlug?: string
  farmerRegion?: string
  farmerName?: string
  farmerVillage?: string
  defaultMethod: string
  farmerSoilPh?: number | null
  /** Open straight into this produce's edit form (wholesale "Add more stock"). */
  initialEditId?: string | null
  onClose: () => void
  onChanged: () => void
}) {
  const { tx, L } = useLang()
  // Phone Back closes this sheet, not the dashboard (2026-11-05).
  useBackToClose(true, onClose)
  const [rows, setRows] = useState<ListingRow[]>([])
  const [loading, setLoading] = useState(true)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [editingRow, setEditingRow] = useState<ListingRow | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  // An aggregator without a Selling plan: every produce is hidden from buyers.
  const hiddenFromBuyers = useHiddenFromBuyers(farmerId)

  const load = useCallback(async () => {
    setLoading(true)
    // select('*') keeps this migration-tolerant: the per-produce quality columns
    // (soil_ph, pesticide_result, how_we_grow) may not exist until the migration
    // runs, and naming a missing column in select(...) would error the whole load.
    const { data, error: err } = await supabase
      .from('produce_listings')
      .select('*')
      .eq('farmer_id', farmerId)
      .order('created_at', { ascending: false })
    setLoading(false)
    if (err) { setError(err.message); return }
    setRows((data ?? []) as ListingRow[])
  }, [farmerId])

  // Opened from a wholesale low-stock alert: go straight to that produce's
  // edit form (its harvests are where stock is added). Once only.
  const [openedInitial, setOpenedInitial] = useState(false)
  if (!openedInitial && initialEditId && rows.length) {
    setOpenedInitial(true)
    const row = rows.find((r) => r.id === initialEditId)
    if (row) setEditingRow(row)
  }

  useEffect(() => { load() }, [load])

  // Pause/Suspend use the anon client + RLS UPDATE policy — the same public-write
  // model as Add/Delete produce. .select('id') confirms a row actually changed;
  // an empty result means the RLS UPDATE policy is missing (the write would
  // otherwise silently match 0 rows and never persist).
  const setListingStatus = async (row: ListingRow, next: string) => {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: next } : r)))
    setError('')
    // Through the owner-checked route (security fix): the public key can no
    // longer change any listing's status.
    const r = await farmerFetch('/api/farmer/update-listing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listingId: row.id, payload: { status: next } }),
    }).catch(() => null)
    const j = r ? await r.json().catch(() => null) : null
    if (!r) { setError(L('Could not update — please try again.', 'నవీకరించలేకపోయాం — మళ్ళీ ప్రయత్నించండి.')); load() }
    else if (!r.ok) { setError(sellingLockText(j?.error ?? '', L) || L('Could not update — please try again.', 'నవీకరించలేకపోయాం — మళ్ళీ ప్రయత్నించండి.')); load() }
    else { onChanged() }
  }

  // Pause hides a listing from consumers without deleting it; Resume brings it
  // back. Unlike Delete this is fully reversible. We flip the status between
  // 'paused' and 'available' — consumer queries only ever show 'available'.
  //
  // This is the farmer's only take-down. There used to be a second button,
  // Suspend ('suspended_by_farmer'), that did exactly the same thing; it was
  // removed because two identical controls only raised the question of which to
  // press, and "suspend" already means a *moderator* take-down ('suspended')
  // elsewhere in the app. Legacy rows are migrated to 'paused' by
  // scripts/remove-farmer-suspend-migration.sql.
  const handleTogglePause = (row: ListingRow) =>
    setListingStatus(row, row.status === 'paused' ? 'available' : 'paused')

  const handleDelete = async (row: ListingRow) => {
    if (!confirm(tx.confirmDelete.replace('{name}', row.name))) return

    setDeletingId(row.id)
    setError('')
    const r = await farmerFetch(`/api/farmer/listings/${row.id}`, { method: 'DELETE' }).catch(() => null)
    setDeletingId(null)
    if (!r || !r.ok) {
      // 409 = it has orders: say what to do instead.
      const j = r ? await r.json().catch(() => null) : null
      setError(r?.status === 409 ? tx.deleteBlocked : (j?.error ?? tx.deleteBlocked))
      return
    }
    setRows((prev) => prev.filter((r) => r.id !== row.id))
    onChanged()
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 bg-white flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <div>
            <h3 className="font-extrabold text-gray-900 text-base leading-tight">
              {tx.yourProduce}
            </h3>
            <p className="text-xs text-gray-500">{tx.manageOrDelete}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 text-3xl leading-none p-1">×</button>
        </div>

        <div className="p-4 space-y-3">
          {/* Add produce from inside the popup too (second entry point
              besides the dashboard button). */}
          <button
            onClick={() => setShowAddForm(true)}
            className="w-full bg-green-700 text-white font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 active:bg-green-800"
          >
            <span className="text-lg leading-none">+</span>
            {L('Add New Harvest', 'కొత్త కోత చేర్చండి')}
          </button>

          {loading && (
            <div className="text-center py-10">
              <div className="w-10 h-10 border-4 border-green-700 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-gray-500 text-sm mt-3">{tx.loadingLabel}</p>
            </div>
          )}

          {!loading && error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{error}</p>
          )}

          {!loading && rows.length === 0 && !error && (
            <div className="text-center py-10">
              <div className="text-5xl mb-2">🌾</div>
              <p className="font-semibold text-gray-700 text-sm">{tx.noProduceYet}</p>
            </div>
          )}

          {!loading && rows.map((row) => (
            <ListingRowCard
              key={row.id}
              row={row}
              farmerId={farmerId}
              hiddenFromBuyers={hiddenFromBuyers}
              deleting={deletingId === row.id}
              onDelete={() => handleDelete(row)}
              onEdit={() => setEditingRow(row)}
              onTogglePause={() => handleTogglePause(row)}
            />
          ))}
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-100 px-4 py-3">
          <button
            onClick={onClose}
            className="w-full border-2 border-gray-300 text-gray-700 font-semibold py-3 rounded-xl text-sm"
          >
            {tx.close}
          </button>
        </div>
      </div>

      {/* Edit listing overlay */}
      {editingRow && (
        <div className="fixed inset-0 bg-black/60 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto">
            <ProduceListingForm
              farmerId={farmerId}
              farmerSlug={farmerSlug}
              farmerRegion={farmerRegion}
              farmerName={farmerName}
              farmerVillage={farmerVillage}
              defaultMethod={defaultMethod}
              farmerSoilPh={farmerSoilPh}
              editData={editingRow}
              pinnedHeader
              onClose={() => setEditingRow(null)}
              onPublished={(saved) => {
                if (saved && editingRow) {
                  setRows((prev) => prev.map((r) => r.id === editingRow.id ? { ...r, ...saved } : r))
                }
                setEditingRow(null)
                load()
                onChanged()
              }}
            />
          </div>
        </div>
      )}

      {/* Add listing overlay — opened by the in-popup "Add New Produce" button */}
      {showAddForm && (
        <div className="fixed inset-0 bg-black/60 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto">
            <ProduceListingForm
              farmerId={farmerId}
              farmerSlug={farmerSlug}
              farmerRegion={farmerRegion}
              farmerName={farmerName}
              farmerVillage={farmerVillage}
              defaultMethod={defaultMethod}
              farmerSoilPh={farmerSoilPh}
              pinnedHeader
              onClose={() => setShowAddForm(false)}
              onPublished={() => {
                setShowAddForm(false)
                load()
                onChanged()
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}


function ListingRowCard({
  row,
  farmerId,
  hiddenFromBuyers = false,
  deleting,
  onDelete,
  onEdit,
  onTogglePause,
}: {
  row: ListingRow
  farmerId: string
  hiddenFromBuyers?: boolean
  deleting: boolean
  onDelete: () => void
  onEdit: () => void
  onTogglePause: () => void
}) {
  const { tx, L } = useLang()
  const emoji = row.emoji ?? '🌿'

  const isPaused = row.status === 'paused'
  const statusLabel =
    row.status === 'available'
      ? tx.availableLabel
      : row.status === 'coming_soon'
      ? tx.comingSoon
      : row.status === 'paused'
      ? L('Paused by farmer', 'రైతు నిలిపివేశారు')
      : row.status === 'suspended'
      ? L('Suspended', 'నిలిపివేయబడింది')
      : row.status === 'sold_out'
      ? L('Sold out', 'అయిపోయింది')
      : row.status
  const statusColor =
    row.status === 'available'
      ? 'bg-green-100 text-green-800'
      : row.status === 'coming_soon'
      ? 'bg-amber-100 text-amber-800'
      : row.status === 'paused'
      ? 'bg-purple-100 text-purple-800'
      : row.status === 'suspended'
      ? 'bg-orange-100 text-orange-800'
      : 'bg-gray-100 text-gray-700'
  // Farmer can pause/resume their own active or sold-out listings, but not ones
  // a moderator suspended or that are still coming soon.
  const canPause = row.status === 'available' || row.status === 'sold_out' || row.status === 'paused'

  return (
    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
      <div className="flex gap-3 p-3">
        {row.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={row.image_url}
            alt={row.name}
            loading="lazy"
            className="rounded-xl w-16 h-16 object-cover flex-shrink-0 bg-gray-100"
          />
        ) : (
          <div className="bg-green-50 rounded-xl w-16 h-16 flex items-center justify-center text-3xl flex-shrink-0">
            {emoji}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-bold text-gray-900 text-sm truncate">{row.name}</h4>
              {row.variety && <p className="text-xs text-gray-500 truncate">{row.variety}</p>}
            </div>
            <span className={`${statusColor} text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap`}>
              {statusLabel}
            </span>
          </div>
          <div className="flex items-center gap-3 mt-2 text-xs text-gray-600 flex-wrap">
            {/* A pack shows its own price ("₹100/100 g pack"), as buyers see
                it — not the derived ₹/kg (2026-12-19). */}
            {listPriceLabel(row) && (
              <span className="font-bold text-green-700 text-sm">
                {listPriceLabel(row)!.price}
                <span className="text-gray-400 font-normal text-xs">{listPriceLabel(row)!.per}</span>
              </span>
            )}
            {row.stock_qty != null && (
              <span className="font-semibold text-gray-700">{row.stock_qty} {row.unit || tx.kgLabel}</span>
            )}
            {row.method && (
              <span className="bg-green-50 text-green-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                {row.method}
              </span>
            )}
          </div>
          {hiddenFromBuyers && <div className="mt-2"><HiddenFromBuyersTag /></div>}
        </div>
      </div>

      <div className="px-3 pb-3 space-y-2">

        {/* Pause — the farmer's reversible hide-from-buyers control, distinct
            from Delete. Flips to Resume once the listing is paused. */}
        {canPause && (
          <div className="flex gap-2">
            <button
              onClick={onTogglePause}
              className={`flex-1 font-bold py-2.5 rounded-xl text-sm border ${
                isPaused
                  ? 'border-green-600 text-green-700 active:bg-green-50'
                  : 'border-purple-300 text-purple-700 active:bg-purple-50'
              }`}
            >
              {isPaused ? L('▶ Resume', 'తిరిగి చూపించు') : L('⏸ Pause', 'అమ్మకం ఆపండి')}
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <button
            onClick={onEdit}
            className="flex-1 border border-blue-200 text-blue-700 font-bold py-2.5 rounded-xl text-sm active:bg-blue-50"
          >
            ✏️ {tx.editListing}
          </button>
          <button
            onClick={onDelete}
            disabled={deleting}
            className="flex-1 border border-red-200 text-red-600 font-bold py-2.5 rounded-xl text-sm active:bg-red-50 disabled:opacity-50"
          >
            {deleting ? tx.deleting : `🗑 ${tx.deleteProduce}`}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─── Earnings summary card ──────────────────────────────────── */
function EarningsCard({
  revenue,
  orderCount,
  weekly,
}: {
  revenue: number
  orderCount: number
  weekly: number[]
}) {
  const { tx, L } = useLang()
  const maxWeek = Math.max(...weekly, 1)

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <h2 className="font-extrabold text-gray-900 text-base leading-tight">
        {tx.earningsTitle}
      </h2>

      {revenue === 0 ? (
        <p className="text-gray-400 text-sm mt-3">{tx.earningsNoData}</p>
      ) : (
        <>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-3xl font-black text-green-800">
              {tx.earningsRevenue.replace('{amount}', String(revenue))}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            {tx.earningsOrders.replace('{n}', String(orderCount))}
          </p>

          {/* 4-week bar chart */}
          <div className="flex items-end gap-2 mt-4 h-14">
            {weekly.map((amt, i) => {
              const pct = Math.round((amt / maxWeek) * 100)
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1">
                  <div className="w-full bg-gray-100 rounded-t-md relative" style={{ height: '40px' }}>
                    <div
                      className="absolute bottom-0 left-0 right-0 bg-green-600 rounded-t-md transition-all"
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-gray-400 font-medium">
                    {tx.weekLabel.replace('{n}', String(i + 1))}
                  </span>
                  {amt > 0 && (
                    <span className="text-[9px] font-bold text-green-700">₹{amt}</span>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

/* ─── Farm photos section ───────────────────────────────────── */
type MediaRow = { id: string; url: string; caption?: string }

function FarmPhotosSection({ farmerId }: { farmerId: string }) {
  const { L } = useLang()
  const [photos, setPhotos] = useState<MediaRow[]>([])
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase
      .from('media')
      .select('id, url, caption')
      .eq('farmer_id', farmerId)
      .eq('type', 'photo')
      .order('sort_order', { ascending: true })
      .then(({ data }) => setPhotos((data ?? []) as MediaRow[]))
  }, [farmerId])

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) { setError(L('Please pick an image file.', 'దయచేసి ఒక చిత్ర ఫైల్ ఎంచుకోండి.')); return }
    if (file.size > 8 * 1024 * 1024) { setError(L('Image must be under 8 MB.', 'చిత్రం 8 MB లోపు ఉండాలి.')); return }
    setError('')
    setUploading(true)

    const compressed = await compressImage(file)
    // Signed upload to the seller's own folder, then the gallery row — both
    // through the server (security fix).
    const up = await uploadFarmImage(compressed, 'gallery')
    if (up.err || !up.url) { setError(up.err ?? 'Upload failed'); setUploading(false); return }
    const r = await farmerFetch('/api/farmer/media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: up.url }),
    }).catch(() => null)
    const j = r ? await r.json().catch(() => null) : null
    const inserted = j?.photo
    if (!r || !r.ok || !inserted) {
      setError(`Could not save photo: ${j?.error ?? 'unknown error'}`)
      setUploading(false)
      return
    }
    setPhotos((prev) => [...prev, inserted as MediaRow])
    setUploading(false)
  }

  const handleDelete = async (photo: MediaRow) => {
    if (!confirm(L('Remove this photo?', 'ఈ ఫోటో తీసివేయాలా?'))) return
    setDeletingId(photo.id)
    const r = await farmerFetch(`/api/farmer/media/${photo.id}`, { method: 'DELETE' }).catch(() => null)
    setDeletingId(null)
    if (!r || !r.ok) { setError(L('Could not remove the photo.', 'ఫోటో తీసివేయలేకపోయాం.')); return }
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="font-extrabold text-gray-900 text-base leading-tight">{L('Farm Photos', 'పొలం ఫోటోలు')}</h2>
          <p className="text-xs text-gray-500 mt-0.5">{L('Visible on your public profile', 'మీ పబ్లిక్ ప్రొఫైల్‌లో కనిపిస్తుంది')}</p>
        </div>
        <label className={`flex items-center gap-1.5 bg-green-700 text-white text-xs font-bold px-3 py-2 rounded-xl cursor-pointer active:bg-green-800 ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
          {uploading ? (
            <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            <span>+</span>
          )}
          {uploading ? 'Uploading…' : 'Add Photo'}
          <input type="file" accept="image/*" onChange={handlePick} className="hidden" />
        </label>
      </div>

      {error && (
        <p className="text-xs text-red-600 bg-red-50 rounded-xl px-3 py-2 mb-3">{error}</p>
      )}

      {photos.length === 0 && !uploading ? (
        <div className="text-center py-8 border-2 border-dashed border-gray-200 rounded-xl">
          <p className="text-3xl mb-2">📷</p>
          <p className="text-sm font-semibold text-gray-500">{L('No farm photos yet', 'ఇంకా పొలం ఫోటోలు లేవు')}</p>
          <p className="text-xs text-gray-400 mt-1">{L('Add photos of your farm, fields, and harvests', 'మీ పొలం, చేలు, కోతల ఫోటోలు జోడించండి')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {photos.map((photo) => (
            <div key={photo.id} className="relative aspect-square rounded-xl overflow-hidden border border-gray-100 bg-gray-50">
              <NextImage src={photo.url} alt="" fill sizes="33vw" className="object-cover" />
              <button
                onClick={() => handleDelete(photo)}
                disabled={deletingId === photo.id}
                className="absolute top-1 right-1 w-6 h-6 bg-black/60 text-white rounded-full text-xs font-bold flex items-center justify-center"
              >
                {deletingId === photo.id ? '…' : '×'}
              </button>
            </div>
          ))}
          {uploading && (
            <div className="aspect-square rounded-xl border-2 border-dashed border-green-300 bg-green-50 flex items-center justify-center">
              <span className="w-6 h-6 border-2 border-green-600 border-t-transparent rounded-full animate-spin" />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ─── Loading screen ────────────────────────────────────────── */
function LoadingScreen() {
  const { tx, L } = useLang()
  return (
    <main className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center space-y-3">
        <div className="w-12 h-12 border-4 border-green-700 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-gray-500 text-sm">{tx.loadingLabel}</p>
      </div>
    </main>
  )
}

/* ─── Farmer not found ──────────────────────────────────────── */
function FarmerNotFound({ onLogout }: { onLogout: () => void }) {
  const { tx, L } = useLang()
  return (
    <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="text-center max-w-sm space-y-4">
        <div className="text-6xl">🌾</div>
        <h2 className="text-xl font-extrabold text-gray-900">{tx.sessionExpired}</h2>
        <p className="text-gray-500 text-sm">{tx.sessionExpiredHelp}</p>
        <button onClick={onLogout} className="bg-green-700 text-white font-bold px-6 py-3 rounded-xl text-sm">
          {tx.loginAgain}
        </button>
      </div>
    </main>
  )
}
