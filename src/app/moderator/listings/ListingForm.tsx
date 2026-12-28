'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { uploadFarmImage } from '@/lib/farmImageUpload'
import DeliveryFields, { type DeliveryMode } from '@/components/DeliveryFields'
import { DeliverySettingsSummary } from '@/components/DeliverySettings'
import type { DeliverySettings } from '@/lib/deliverySettings'
import PickupPointsSummary from '@/components/moderator/PickupPointsSummary'
import { EMPTY_COURIER_FORM, resolveCourier, type CourierForm } from '@/lib/courierOptions'
import { clearDraft, draftHasContent, draftKey, draftPhotos, readDraft, writeDraft } from '@/lib/formDraft'
import HarvestManager from '@/components/HarvestManager'
import { AddSourceFarmerInline, useSourceFarmers, sourceFarmerLabel } from '@/components/SourceFarmerPicker'
import SellHowFields, { perUnitPriceRow, type RetailSellForm } from '@/components/SellHowFields'
import { resolveRetailPack, unitAllowsRetailPacks, type PackTierForm } from '@/lib/packPricing'
import { parseDeliveryMode } from '@/lib/fulfillment'
import { photosFromSaved, resolvePhotoUrls, type PhotoItem } from '@/lib/photoList'
import PhotoPicker from '@/components/PhotoPicker'
import { ExtraCard, ProducePicker, ReviewRow, WizardNav, WizardProgress } from '@/components/ProduceWizard'
import { firstFailingStep, firstWizardStep, nextWizardStep, prevWizardStep, wizardSteps, NO_PHOTO_NOTE, SKIP_PHOTO, type WizardStep } from '@/lib/produceWizard'
import type { CatalogItem } from '@/lib/produceCatalog'
import {
  EMPTY_WHOLESALE_FORM, resolveWholesaleForm, offersRetail, wholesaleRequestBody, bothPricesError, type WholesaleForm,
} from '@/lib/wholesale'

// The moderator area is English-only (staff screens), so the shared wholesale
// section is given an English-only translator here.
const EN = (en: string) => en

// Shared add/edit form for a farmer's harvest listing, used by both
//   /moderator/listings/new          (mode="create")
//   /moderator/listings/[id]/edit    (mode="edit")
// Create posts to /api/moderator/listings; edit PUTs to that listing's [id].
//
// Kept at full parity with the FARMER's Edit Harvest form (moderators register
// farmers and add/edit harvests on their behalf, so they get every field the
// farmer has): icon, name, variety, method, category, unit, stock, brix,
// shelf life, delivery method (pickup/courier/both + charge & radius), three
// price tiers, photos, soil quality (organic carbon, pH), pesticide result,
// and description.
//
// Harvest date/time differs by mode, exactly as it does for the farmer:
//   create — one "first harvest" date seeds the produce's initial harvest row.
//   edit   — the shared <HarvestManager api="moderator"> panel owns harvests, so the moderator
//            can log MANY picks per produce instead of editing a single date.

export type ListingFormValues = {
  name: string
  variety: string
  method: string
  category: string
  unit: string
  sale_step: string
  stock_qty: string
  description: string
  video_url: string
  brix: string
  harvest_date: string
  shelf_life_days: string
  price_tier_1_qty: string
  price_tier_1_price: string
  price_tier_2_qty: string
  price_tier_2_price: string
  price_tier_3_price: string
  soil_organic_carbon: string
  soil_ph: string
  pesticide_result: string
  availability_from: string
  availability_to: string
  harvest_frequency: string
  harvest_frequency_count: string
  // How this produce is fulfilled: pickup only, farmer courier, or both. Mirrors
  // the farmer form's Delivery method — the cart uses it to constrain each line's
  // pickup/delivery choice, so it must be settable here too.
  delivery_mode: string
  delivery_charge: string
  delivery_radius_km: string
  // Aggregator sellers only: which of their source farmers grows this produce.
  // Mirrors the farmer dashboard's produce form — the selection lives on the
  // produce, and every harvest logged against it inherits the farmer.
  source_farmer_id: string
}

export const EMPTY_LISTING_FORM: ListingFormValues = {
  name: '', variety: '', method: 'natural', category: '', unit: 'kg', sale_step: '1',
  stock_qty: '', description: '', video_url: '', brix: '', harvest_date: '', shelf_life_days: '',
  price_tier_1_qty: '1', price_tier_1_price: '',
  price_tier_2_qty: '', price_tier_2_price: '',
  price_tier_3_price: '',
  soil_organic_carbon: '', soil_ph: '', pesticide_result: '',
  availability_from: '', availability_to: '',
  harvest_frequency: '', harvest_frequency_count: '',
  // Empty on purpose: the moderator has to pick, same as the farmer form.
  delivery_mode: '', delivery_charge: '', delivery_radius_km: '',
  source_farmer_id: '',
}

const EMOJIS = ['📦', '🍅', '🥬', '🥕', '🧅', '🥔', '🍆', '🌶️', '🥭', '🍌', '🍋', '🥥', '🌽', '🫛']
const UNITS = ['kg', 'g', 'litre', 'dozen', 'piece', 'bunch']
// Mirrors the farmer form's category options (drives the consumer category filter).
const CATEGORIES = [
  { v: 'vegetables', label: 'Vegetables' },
  { v: 'fruits', label: 'Fruits' },
  { v: 'grains', label: 'Grains & Pulses' },
  { v: 'oils', label: 'Oils & Ghee' },
  { v: 'leafy', label: 'Leafy Greens' },
  { v: 'spices', label: 'Spices' },
  { v: 'other', label: 'Other' },
]

type FarmerOption = { id: string; name: string; village: string | null }

export default function ListingForm({
  mode,
  zone,
  listingId,
  initialForm = EMPTY_LISTING_FORM,
  initialEmoji = '📦',
  initialFarmerId = '',
  initialImages = [],
  fixedFarmerName,
  initialWholesale = EMPTY_WHOLESALE_FORM,
  wholesaleReady = false,
  lowStock = null,
  initialCourier = EMPTY_COURIER_FORM,
  initialRetailPack = { packSize: '', packPrice: '', tiers: [] },
  packReady = false,
}: {
  mode: 'create' | 'edit'
  zone: string
  listingId?: string
  initialForm?: ListingFormValues
  initialEmoji?: string
  initialFarmerId?: string
  initialImages?: string[]
  fixedFarmerName?: string
  /** Retail / Wholesale / Both and the wholesale details, for Edit. */
  initialWholesale?: WholesaleForm
  /** The loaded row has the wholesale columns (migration has run). */
  wholesaleReady?: boolean
  /** Wholesale hidden because stock is below the minimum (edit only). */
  lowStock?: { left: number; min: number } | null
  /** The Delivery step's courier part (2026-11-10), for Edit. */
  initialCourier?: CourierForm
  /** Retail pack (2026-11-10), for Edit. */
  initialRetailPack?: { packSize: string; packPrice: string; tiers: PackTierForm[] }
  /** The loaded row has the pack columns (scripts/pack-pricing-migration.sql has run). */
  packReady?: boolean
}) {
  const router = useRouter()

  const [farmers, setFarmers] = useState<FarmerOption[]>([])
  const [loadingFarmers, setLoadingFarmers] = useState(mode === 'create')

  const [farmerId, setFarmerId] = useState(initialFarmerId)
  const [emoji, setEmoji] = useState(initialEmoji)
  const [form, setForm] = useState<ListingFormValues>(initialForm)
  // Photos: one ordered list, item 0 = cover. New picks are uploaded to
  // Supabase storage on submit.
  const [photos, setPhotos] = useState<PhotoItem[]>(() => photosFromSaved(null, initialImages))
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [wholesale, setWholesale] = useState<WholesaleForm>(initialWholesale)
  const [courier, setCourier] = useState<CourierForm>(initialCourier)
  // The farmer's profile delivery settings (2026-11-27), once the summary loads them.
  const [deliverySettings, setDeliverySettings] = useState<DeliverySettings | null | undefined>(undefined)
  const [retailPack, setRetailPack] = useState<{ packSize: string; packPrice: string; packTiers: PackTierForm[] }>({
    packSize: initialRetailPack.packSize, packPrice: initialRetailPack.packPrice, packTiers: initialRetailPack.tiers,
  })

  // Only fires for an aggregator seller; a plain farmer gets no extra field.
  // Keyed on the chosen farmer, so switching sellers in create mode reloads
  // the right registry.
  const { isAggregator, sourceFarmers, noSourceFarmers, addSourceFarmer } = useSourceFarmers(farmerId)

  // Switching the seller invalidates any farmer already chosen — it belongs to
  // the previous aggregator's list, and the DB refuses a cross-aggregator
  // attribution. Skipped on the first render so an edit keeps its saved value.
  const [lastFarmerId, setLastFarmerId] = useState(initialFarmerId)
  if (farmerId !== lastFarmerId) {
    setLastFarmerId(farmerId)
    if (form.source_farmer_id) setForm((f) => ({ ...f, source_farmer_id: '' }))
  }

  const set = (k: keyof ListingFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  // ── Draft: survives the page reloading (2026-11-05) — Android often closes
  // the browser tab while the camera app is open, and the form came back empty.
  // Same helper as the farmer form (src/lib/formDraft.ts). Cleared on save.
  const draftK = draftKey('moderator-produce', zone || 'zone', mode === 'edit' ? listingId ?? null : null)
  useEffect(() => {
    const d = readDraft<{ farmerId?: string; emoji?: string; form?: ListingFormValues; wholesale?: WholesaleForm; courier?: CourierForm; photos?: PhotoItem[]; retailPack?: typeof retailPack }>(draftK)
    if (!d) return
    if (mode === 'create' && typeof d.farmerId === 'string') { setFarmerId(d.farmerId); setLastFarmerId(d.farmerId) }
    if (typeof d.emoji === 'string') setEmoji(d.emoji)
    if (d.form && typeof d.form === 'object') setForm((f) => ({ ...f, ...d.form }))
    if (d.wholesale && typeof d.wholesale === 'object') setWholesale((w) => ({ ...w, ...d.wholesale }))
    if (d.courier && typeof d.courier === 'object') setCourier((c) => ({ ...c, ...d.courier }))
    if (d.retailPack && typeof d.retailPack === 'object') setRetailPack((r) => ({ ...r, ...d.retailPack }))
    if (Array.isArray(d.photos) && d.photos.length) setPhotos(d.photos)
    // Once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const draftJson = JSON.stringify({ farmerId, emoji, form, wholesale, courier, retailPack, photos: draftPhotos(photos) })
  useEffect(() => {
    const t = setTimeout(() => {
      const d = JSON.parse(draftJson) as { farmerId: string; form: Record<string, unknown>; photos: PhotoItem[] }
      if (mode === 'edit' || d.farmerId || d.photos.length || draftHasContent(d.form, ['price_tier_1_qty', 'unit', 'delivery_mode', 'shelf_life_days', 'method'])) writeDraft(draftK, JSON.parse(draftJson))
    }, 400)
    return () => clearTimeout(t)
  }, [draftJson, draftK, mode])

  // Both: wholesale must be cheaper than every retail price (same rule as the
  // farmer form; the API checks it again). Tier 2 counts only with its qty,
  // because the API saves it only then.
  // Packs are compared as ₹ per unit (perUnitPriceRow).
  const retailSell: RetailSellForm = {
    price: form.price_tier_1_price, tier1Qty: form.price_tier_1_qty,
    price2: form.price_tier_2_qty ? form.price_tier_2_price : '', price2Qty: form.price_tier_2_qty,
    price3: form.price_tier_3_price, saleStep: form.sale_step, ...retailPack,
  }
  const onRetailSell = (p: Partial<RetailSellForm>) => {
    setForm((f) => ({
      ...f,
      ...(p.price !== undefined ? { price_tier_1_price: p.price } : {}),
      ...(p.tier1Qty !== undefined ? { price_tier_1_qty: p.tier1Qty } : {}),
      ...(p.price2 !== undefined ? { price_tier_2_price: p.price2 } : {}),
      ...(p.price2Qty !== undefined ? { price_tier_2_qty: p.price2Qty } : {}),
      ...(p.price3 !== undefined ? { price_tier_3_price: p.price3 } : {}),
      ...(p.saleStep !== undefined ? { sale_step: p.saleStep } : {}),
    }))
    if (p.packSize !== undefined || p.packPrice !== undefined || p.packTiers !== undefined) {
      setRetailPack((r) => ({
        packSize: p.packSize ?? r.packSize, packPrice: p.packPrice ?? r.packPrice, packTiers: p.packTiers ?? r.packTiers,
      }))
    }
  }
  const retailPacked = offersRetail(wholesale.saleMode) && unitAllowsRetailPacks(form.unit) && retailPack.packSize !== ''
  const bothPriceErr = bothPricesError(perUnitPriceRow(wholesale, { ...retailSell, price2: form.price_tier_2_qty ? form.price_tier_2_price : '' }, form.unit))

  // ── The screens, the same as the farmer's (src/lib/produceWizard.ts,
  // 2026-12-16): one question per screen, must-fill first, the optional
  // details on one "+ Add" screen, then Check. Create starts at the picture
  // grid; edit opens on Check, where every row jumps to its screen.
  const steps = wizardSteps({ isAggregator })
  const [step, setStep] = useState<WizardStep>(firstWizardStep(mode === 'edit'))
  const formTop = useRef<HTMLFormElement>(null)
  const stepError = (s: WizardStep): string | null => {
    switch (s) {
      case 'what':
        if (mode === 'create' && !farmerId) return 'Choose a farmer.'
        return form.name.trim() ? null : 'Harvest name is required.'
      case 'grower':
        return isAggregator && !form.source_farmer_id ? 'Choose the farmer who grows this produce.' : null
      case 'photo':
        return null // optional (owner, 2026-12-28)
      case 'price': {
        const pack = resolveRetailPack({ unit: form.unit, packSize: retailPacked ? retailPack.packSize : '', packPrice: retailPack.packPrice, tiers: retailPack.packTiers })
        if (!pack.ok) return pack.error.en
        const ws = resolveWholesaleForm(wholesale, form.unit)
        if (!ws.ok) return ws.error.en
        if (bothPriceErr) return bothPriceErr.en
        if (!retailPacked && offersRetail(wholesale.saleMode) && !(Number(form.price_tier_1_price) > 0)) return 'Enter the retail price.'
        return null
      }
      case 'stock': {
        // Only create carries a first harvest date — it seeds the first harvest row.
        if (mode === 'create' && !form.harvest_date) return 'Harvest date & time is required.'
        const d = parseInt(form.shelf_life_days, 10)
        return form.shelf_life_days && Number.isFinite(d) && d > 0 ? null : 'Shelf life (days) is required.'
      }
      case 'delivery': {
        if (!parseDeliveryMode(form.delivery_mode)) return 'Choose a delivery method: Pickup only, I will courier, or Both.'
        const c = resolveCourier({ deliveryMode: form.delivery_mode, ...courier, settings: deliverySettings })
        return c.ok ? null : c.error.en
      }
      default:
        return null
    }
  }
  const goTo = (s: WizardStep) => {
    setError('')
    setStep(s)
    requestAnimationFrame(() => formTop.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const goNext = () => {
    const e = stepError(step)
    if (e) { setError(e); return }
    goTo(nextWizardStep(steps, step))
  }
  const goBack = prevWizardStep(steps, step)
  const pickProduce = (c: CatalogItem) => {
    setEmoji(c.emoji)
    setForm((f) => ({ ...f, name: c.name, category: c.category, unit: c.unit, shelf_life_days: String(c.shelfLifeDays) }))
    setError('')
  }

  // Farmer list is only needed when creating (edit keeps the listing's farmer).
  useEffect(() => {
    if (mode !== 'create') return
    fetch('/api/moderator/farmers', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((j) => setFarmers((j.farmers ?? []).map((f: { id: string; name: string; village: string | null }) => ({ id: f.id, name: f.name, village: f.village }))))
      .catch(() => setError('Could not load farmers.'))
      .finally(() => setLoadingFarmers(false))
  }, [mode])

  // Upload one image through a one-time signed link (security fix,
  // 2026-11-04): into the farmer's folder when they are in this moderator's
  // zone, else the moderator's onboarding folder.
  const uploadImage = async (file: File): Promise<string | null> => {
    const r = await uploadFarmImage(file, 'produce', farmerId || null)
    if (r.err) { setError(`Image ${r.err.charAt(0).toLowerCase()}${r.err.slice(1)}`); return null }
    return r.url
  }

  const submit = async () => {
    if (submitting) return
    // Something unfinished: open that screen, with its message.
    const failing = firstFailingStep(steps, stepError)
    if (failing) { setStep(failing.step); setError(failing.error); return }
    if (mode === 'create' && !farmerId) { setError('Choose a farmer.'); return }
    if (!form.name.trim()) { setError('Harvest name is required.'); return }
    // Only the create flow carries a harvest date — it seeds the produce's first
    // harvest row. In edit mode HarvestManager owns the harvests.
    if (mode === 'create' && !form.harvest_date) { setError('Harvest date & time is required.'); return }
    const shelfNum = parseInt(form.shelf_life_days, 10)
    if (!form.shelf_life_days || !Number.isFinite(shelfNum) || shelfNum <= 0) {
      setError('Shelf life (days) is required.'); return
    }
    // An aggregator's produce must name the farmer behind it (the DB trigger
    // refuses it otherwise). Same rule the farmer dashboard enforces.
    if (isAggregator && !form.source_farmer_id) {
      setError('Choose the farmer who grows this produce.'); return
    }
    if (!parseDeliveryMode(form.delivery_mode)) {
      setError('Choose a delivery method: Pickup only, I will courier, or Both.'); return
    }
    // Delivery step: same rules as the farmer form; the API checks them again.
    const courierResult = resolveCourier({ deliveryMode: form.delivery_mode, ...courier, settings: deliverySettings })
    if (!courierResult.ok) { setError(courierResult.error.en); return }
    // Same wholesale rules as the farmer form; the API checks them again.
    const wholesaleResult = resolveWholesaleForm(wholesale, form.unit)
    if (!wholesaleResult.ok) { setError(wholesaleResult.error.en); return }
    if (bothPriceErr) { setError(bothPriceErr.en); return }
    // Retail packs: same rules as the farmer form; the API checks them again
    // and derives the per-unit columns from the pack.
    const packResult = resolveRetailPack({ unit: form.unit, packSize: retailPacked ? retailPack.packSize : '', packPrice: retailPack.packPrice, tiers: retailPack.packTiers })
    if (!packResult.ok) { setError(packResult.error.en); return }
    if (!retailPacked && offersRetail(wholesale.saleMode) && !(Number(form.price_tier_1_price) > 0)) { setError('Enter the retail price.'); return }
    const packBody = retailPacked || packReady ? packResult.columns : {}
    setError(''); setSubmitting(true)

    // Upload any newly-picked photos first; abort on failure (error is set by
    // uploadImage). The first image becomes the card cover (image_url).
    const allImages = await resolvePhotoUrls(photos, uploadImage)
    if (!allImages) { setSubmitting(false); return }

    const url = mode === 'edit' ? `/api/moderator/listings/${listingId}` : '/api/moderator/listings'
    const method = mode === 'edit' ? 'PUT' : 'POST'
    // Edit mode deliberately omits harvest_date: sending it would make the API
    // rewrite the newest harvest row, silently undoing a pick the moderator just
    // logged in the panel below.
    const { harvest_date, ...editableFields } = form
    const payload = mode === 'edit'
      ? editableFields
      : { ...editableFields, harvest_date }
    // Retail on a server without the wholesale columns sends nothing extra,
    // so an un-migrated environment saves exactly as before.
    const wholesaleBody = wholesaleRequestBody(wholesale, wholesaleReady)

    const r = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        ...payload,
        ...wholesaleBody,
        ...packBody,
        // Courier type, cargo services, who pays, charge, radius and reach.
        ...courierResult.columns,
        farmer_id: farmerId,
        emoji,
        image_url: allImages[0] ?? null,
      }),
    }).catch(() => null)
    if (!r) { setSubmitting(false); setError('Network error.'); return }
    const json = await r.json().catch(() => ({}))
    if (!r.ok) { setSubmitting(false); setError(json?.error ?? (mode === 'edit' ? 'Could not save changes.' : 'Could not add harvest.')); return }

    // Quality fields (category, soil pH, pesticide result, photo gallery) are a
    // best-effort direct write — their columns may not exist until the quality
    // migration is applied, so they must never block the core save. Mirrors the
    // farmer dashboard's qualityPatch exactly.
    const savedId = mode === 'edit' ? listingId : (json?.id as string | undefined)
    if (savedId) {
      await fetch(`/api/moderator/listings/${savedId}/quality`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: form.category || null,
          soil_ph: form.soil_ph ? Number(form.soil_ph) : null,
          pesticide_result: form.pesticide_result.trim() || null,
          image_urls: allImages.length ? allImages : null,
        }),
      }).catch(() => null)
    }

    setSubmitting(false)
    clearDraft(draftK)
    if (mode === 'edit') { router.push('/moderator/listings'); return }
    setDone(true)
  }

  if (done) {
    const farmer = farmers.find((f) => f.id === farmerId)
    return (
      <div className="bg-white rounded-2xl border border-gray-100 p-6 max-w-md">
        <div className="text-4xl mb-2">✅</div>
        <h2 className="text-lg font-extrabold text-gray-900">{form.name} is live</h2>
        <p className="text-sm text-gray-500 mt-1">Added for {farmer?.name ?? 'the farmer'} and visible to buyers now.</p>
        <div className="flex flex-col gap-2 mt-5">
          <button
            onClick={() => { setDone(false); setStep('what'); setFarmerId(''); setEmoji('📦'); setForm(EMPTY_LISTING_FORM); setPhotos([]); setWholesale(EMPTY_WHOLESALE_FORM); setRetailPack({ packSize: '', packPrice: '', packTiers: [] }) }}
            className="bg-green-800 text-white text-sm font-bold px-4 py-3 rounded-xl active:bg-green-900"
          >
            + Add another
          </button>
          <button onClick={() => router.push('/moderator/listings')} className="text-gray-500 text-sm underline">Back to listings</button>
        </div>
      </div>
    )
  }

  const methodLabel: Record<string, string> = { natural: 'Natural', organic: 'Organic', low_chemical: 'Semi Organic', chemical: 'Chemical' }
  const deliveryLabel: Record<string, string> = { pickup: 'Pickup only', courier: 'Courier', both: 'Pickup and courier' }
  const extrasAdded = [form.variety.trim(), form.description.trim() || form.video_url.trim(), form.brix || form.soil_organic_carbon || form.pesticide_result.trim(), form.availability_from || form.harvest_frequency].filter(Boolean).length

  return (
    // Enter in a box moves to the next screen; only Check publishes.
    <form ref={formTop} onSubmit={(e) => { e.preventDefault(); if (step === 'review') submit(); else goNext() }} className="scroll-mt-20 bg-white rounded-2xl border border-gray-100 p-5 max-w-2xl space-y-4">
      <WizardProgress steps={steps} at={step} L={EN} />

      {/* ── What are you selling: the farmer, then a picture or a typed name. */}
      {step === 'what' && (
        <div className="space-y-4">
          <Field label="Farmer *">
            {mode === 'edit' ? (
              <input value={fixedFarmerName ?? '—'} disabled className={`${inputCls} bg-gray-50 text-gray-500`} />
            ) : loadingFarmers ? (
              <p className="text-sm text-gray-400">Loading farmers…</p>
            ) : farmers.length === 0 ? (
              <p className="text-sm text-gray-500">No farmers in your zone yet. Onboard one first.</p>
            ) : (
              <select value={farmerId} onChange={(e) => setFarmerId(e.target.value)} className={inputCls}>
                <option value="">Select a farmer…</option>
                {farmers.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}{f.village ? ` · ${f.village}` : ''}</option>
                ))}
              </select>
            )}
          </Field>
          <ProducePicker selected={form.name} onPick={pickProduce} L={EN} />
          <Field label="Or type the harvest name *">
            <input value={form.name} onChange={set('name')} className={inputCls} placeholder="Tomato" />
          </Field>
        </div>
      )}

      {/* ── Aggregator sellers only: who actually grows this produce. */}
      {step === 'grower' && (
        <div className="space-y-3">
          {noSourceFarmers ? (
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 font-semibold leading-snug">
              This aggregator has no farmers in their list yet. Add the first one below — every produce they list has to name one.
            </p>
          ) : (
            <Field label="Farmer who grows this *">
              <select value={form.source_farmer_id} onChange={set('source_farmer_id')} className={inputCls}>
                <option value="">Select a farmer…</option>
                {sourceFarmers.map((r) => (
                  <option key={r.id} value={r.id}>{sourceFarmerLabel(r)}</option>
                ))}
              </select>
            </Field>
          )}
          {/* "+ Add new farmer" here, so a new grower doesn't mean leaving the form (2026-12-16). */}
          <AddSourceFarmerInline
            endpoint="/api/moderator/source-farmers"
            aggregatorId={farmerId}
            startOpen={noSourceFarmers}
            onAdded={(o) => { addSourceFarmer(o); setForm((f) => ({ ...f, source_farmer_id: o.id })) }}
          />
        </div>
      )}

      {/* ── Photo (optional, owner 2026-12-28). */}
      {step === 'photo' && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">Buyers trust real photos from the farm.</p>
          <PhotoPicker
            photos={photos}
            onChange={setPhotos}
            onError={setError}
            upload={(f) => uploadFarmImage(f, 'produce', farmerId || null).then((r) => r.url)}
          />
          {photos.length === 0 && (
            <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-600">{NO_PHOTO_NOTE.en}</p>
          )}
        </div>
      )}

      {/* ── How do you want to sell — the same block as the farmer's form. */}
      {step === 'price' && (
        <div className="space-y-4">
          {lowStock && (
            <p role="alert" className="text-xs text-amber-900 bg-amber-50 border-2 border-amber-300 rounded-xl px-3 py-2 font-semibold leading-snug">
              🚚 Wholesale is hidden: only {lowStock.left} {form.unit} left, below the minimum of {lowStock.min} {form.unit}.
              Lower the minimum below, switch to Retail, or add stock under Harvest timings. The farmer sees the same alert.
            </p>
          )}
          <SellHowFields
            wholesale={wholesale}
            onWholesale={setWholesale}
            unit={form.unit}
            onUnit={(u) => setForm((f) => ({ ...f, unit: u }))}
            unitOptions={UNITS.map((u) => ({ value: u, label: u }))}
            retail={retailSell}
            onRetail={onRetailSell}
            L={EN}
            priceError={bothPriceErr?.en ?? null}
          />
        </div>
      )}

      {/* ── How much, when, and how long it stays fresh. */}
      {step === 'stock' && (
        <div className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Stock available">
              <input value={form.stock_qty} onChange={set('stock_qty')} type="number" min="0" step="0.1" className={inputCls} placeholder="e.g. 50" />
            </Field>
            {mode === 'create' && (
              <Field label="First harvest date & time *">
                <input value={form.harvest_date} onChange={set('harvest_date')} type="datetime-local" className={inputCls} />
              </Field>
            )}
            <Field label="Shelf life (days) *">
              <input value={form.shelf_life_days} onChange={set('shelf_life_days')} type="number" min="1" step="1" className={inputCls} placeholder="e.g. 5" />
            </Field>
          </div>
          {/* Harvest timings — edit only: a harvest needs a saved produce row. */}
          {mode === 'edit' && listingId && farmerId && (
            <div className="border-t border-gray-100 pt-4 max-w-md">
              <HarvestManager api="moderator"
                listingId={listingId}
                farmerId={farmerId}
                unit={form.unit}
                produceShelfLife={form.shelf_life_days ? parseInt(form.shelf_life_days, 10) : null}
                sourceFarmerId={initialForm.source_farmer_id || null}
              />
            </div>
          )}
        </div>
      )}

      {/* ── Delivery — the same block as the farmer's form. */}
      {step === 'delivery' && (
        <DeliveryFields
          mode={parseDeliveryMode(form.delivery_mode) as DeliveryMode | null}
          onMode={(m) => setForm((f) => ({ ...f, delivery_mode: m }))}
          courier={courier}
          onCourier={setCourier}
          L={EN}
          pickup={<PickupPointsSummary farmerId={farmerId} />}
          settings={courier.courierType && farmerId ? (
            <DeliverySettingsSummary key={farmerId} endpoint={`/api/moderator/farmers/${farmerId}/delivery-settings`} courierType={courier.courierType} L={EN} onSettings={setDeliverySettings} />
          ) : null}
        />
      )}

      {/* ── Optional details as "+ Add" cards, like the farmer's. */}
      {step === 'extras' && (
        <div className="space-y-3">
          <ExtraCard icon="🌱" title="Method" summary={methodLabel[form.method] ?? null} L={EN}>
            <Field label="Method">
              <select value={form.method} onChange={set('method')} className={inputCls}>
                <option value="natural">Natural (no chemicals)</option>
                <option value="organic">Organic</option>
                <option value="low_chemical">Semi Organic</option>
                <option value="chemical">Chemical</option>
              </select>
            </Field>
          </ExtraCard>
          <ExtraCard icon="🏷️" title="Variety" summary={form.variety.trim() || null} L={EN}>
            <Field label="Variety">
              <input value={form.variety} onChange={set('variety')} className={inputCls} placeholder="Country / Hybrid" />
            </Field>
          </ExtraCard>
          <ExtraCard icon="📖" title="Story and video" summary={form.description.trim() || form.video_url.trim() || null} L={EN}>
            <Field label="Description">
              <textarea value={form.description} onChange={set('description')} rows={3} className={inputCls} />
            </Field>
            <Field label="Video link (optional)">
              <input type="url" inputMode="url" placeholder="https://youtube.com/..." value={form.video_url} onChange={set('video_url')} className={inputCls} />
            </Field>
          </ExtraCard>
          <ExtraCard icon="🔬" title="Quality details" summary={[form.brix && `Brix ${form.brix}`, form.soil_organic_carbon && `SOC ${form.soil_organic_carbon}%`, form.soil_ph && `pH ${form.soil_ph}`, form.pesticide_result.trim()].filter(Boolean).join(' · ') || null} L={EN}>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Brix (sweetness)">
                <input value={form.brix} onChange={set('brix')} type="number" min="0" step="0.1" className={inputCls} />
              </Field>
              <Field label="Soil Organic Carbon %">
                <input value={form.soil_organic_carbon} onChange={set('soil_organic_carbon')} type="number" min="0" step="0.1" className={inputCls} />
              </Field>
              <Field label="Soil pH">
                <input value={form.soil_ph} onChange={set('soil_ph')} type="number" min="0" step="0.1" className={inputCls} />
              </Field>
              <Field label="Chemicals / pesticide">
                <input value={form.pesticide_result} onChange={set('pesticide_result')} className={inputCls} placeholder="e.g. None detected" />
              </Field>
            </div>
          </ExtraCard>
          <ExtraCard icon="📅" title="When and how often it is harvested" summary={[form.availability_from && form.availability_to ? `${form.availability_from} → ${form.availability_to}` : form.availability_from || form.availability_to, form.harvest_frequency].filter(Boolean).join(' · ') || null} L={EN}>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Available from">
                <input value={form.availability_from} onChange={set('availability_from')} type="date" className={inputCls} />
              </Field>
              <Field label="Available to">
                <input value={form.availability_to} onChange={set('availability_to')} type="date" min={form.availability_from || undefined} className={inputCls} />
              </Field>
              <Field label="Harvesting frequency">
                <select value={form.harvest_frequency} onChange={set('harvest_frequency')} className={inputCls}>
                  <option value="">Not set</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </Field>
              {form.harvest_frequency && (
                <Field label="Times per cycle">
                  <input value={form.harvest_frequency_count} onChange={set('harvest_frequency_count')} type="number" min="1" step="1" className={inputCls} placeholder="1" />
                </Field>
              )}
            </div>
          </ExtraCard>
          <ExtraCard icon="🗂️" title="Category" summary={CATEGORIES.find((c) => c.v === form.category)?.label ?? null} L={EN}>
            <Field label="Category">
              <select value={form.category} onChange={set('category')} className={inputCls}>
                <option value="">Select a category…</option>
                {CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
              </select>
            </Field>
          </ExtraCard>
          <ExtraCard icon={emoji} title="Icon (shown when there is no photo)" summary={emoji} L={EN}>
            <div className="flex flex-wrap gap-2">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEmoji(e)}
                  className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center ${emoji === e ? 'bg-green-100 ring-2 ring-green-500' : 'bg-gray-50'}`}
                >
                  {e}
                </button>
              ))}
            </div>
          </ExtraCard>
        </div>
      )}

      {/* ── Check: every answer; a tap opens that screen. */}
      {step === 'review' && (
        <div className="rounded-xl border border-gray-200 px-3">
          <ReviewRow L={EN} label="Produce" value={form.name.trim() ? `${emoji} ${form.name.trim()}${form.variety.trim() ? ` (${form.variety.trim()})` : ''}` : 'Not set'} missing={!!stepError('what')} onEdit={() => goTo('what')} />
          <ReviewRow L={EN} label="Farmer" value={mode === 'edit' ? (fixedFarmerName ?? '—') : (farmers.find((f) => f.id === farmerId)?.name ?? 'Not chosen')} missing={mode === 'create' && !farmerId} onEdit={() => goTo('what')} />
          {isAggregator && (
            <ReviewRow L={EN} label="Grown by" value={sourceFarmers.find((r) => r.id === form.source_farmer_id) ? sourceFarmerLabel(sourceFarmers.find((r) => r.id === form.source_farmer_id)!) : 'Not chosen'} missing={!!stepError('grower')} onEdit={() => goTo('grower')} />
          )}
          <ReviewRow L={EN} label="Photos" value={photos.length ? `${photos.length} photo${photos.length > 1 ? 's' : ''}` : 'No photo'} missing={!!stepError('photo')} onEdit={() => goTo('photo')} />
          <ReviewRow L={EN} label="Price" value={stepError('price') ? 'Not finished' : `${wholesale.saleMode}${offersRetail(wholesale.saleMode) && !retailPacked && form.price_tier_1_price ? ` · ₹${form.price_tier_1_price}/${form.unit}` : ''}`} missing={!!stepError('price')} onEdit={() => goTo('price')} />
          <ReviewRow L={EN} label="Stock" value={`${form.stock_qty ? `${form.stock_qty} ${form.unit}` : '—'} · ${form.shelf_life_days ? `fresh ${form.shelf_life_days} days` : 'shelf life not set'}`} missing={!!stepError('stock')} onEdit={() => goTo('stock')} />
          <ReviewRow L={EN} label="Delivery" value={deliveryLabel[form.delivery_mode] ?? 'Not chosen'} missing={!!stepError('delivery')} onEdit={() => goTo('delivery')} />
          <ReviewRow L={EN} label="Extra details" value={`${extrasAdded} added`} onEdit={() => goTo('extras')} />
        </div>
      )}

      {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 font-semibold">{error}</p>}

      <WizardNav
        L={EN}
        busy={submitting}
        onBack={goBack ? () => goTo(goBack) : null}
        onNext={step === 'review' ? () => { submit() } : goNext}
        nextLabel={step === 'review' ? (submitting ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Add harvest') : step === 'extras' ? 'Next: Check ›' : step === 'photo' && photos.length === 0 ? SKIP_PHOTO.en : 'Next ›'}
      />
      {step === 'extras' && (
        <button type="button" onClick={() => goTo('review')} className="w-full py-2 text-sm font-bold text-gray-500">
          Skip — add these later
        </button>
      )}
      <button type="button" onClick={() => { clearDraft(draftK); router.push('/moderator/listings') }} className="w-full py-2 text-sm font-semibold text-gray-500">
        Cancel
      </button>
    </form>
  )
}

const inputCls = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:border-green-500 focus:outline-none'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide block mb-1">{label}</span>
      {children}
    </label>
  )
}
