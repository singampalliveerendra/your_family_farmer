'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { uploadFarmImage } from '@/lib/farmImageUpload'
import LocationSearch from '@/components/LocationSearch'
import LocationPin, { gpsMessage, type PinStart } from '@/components/LocationPin'
import { useSavedPlace } from '@/lib/savedPlace'
import { locate } from '@/lib/gps'
import {
  normalizePickupSchedule, emptyPickupSlot, normalizePickupPhones,
  type PickupSchedule, type PickupPhones,
} from '@/lib/pickup-slots'

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export type Created = {
  id: string
  slug: string
  name: string
  phone: string | null
  activation_code: string | null
}

// The full set of editable fields. On create everything starts blank; on edit
// the page passes the farmer's current values.
export type FarmerInitial = {
  // 'farmer' (grows their own) or 'aggregator' (resells other farmers' produce
  // and must name the source farmer on every harvest). Chosen at creation only —
  // switching an existing seller would orphan their harvests either way.
  account_type: string
  contact_person: string
  how_we_aggregate: string
  name: string
  phone: string
  village: string
  district: string
  method: string
  farm_size_acres: string
  farming_since_year: string
  story_quote: string
  farm_address: string
  upi_id: string
  soil_organic_carbon: string
  soil_ph: string
  water_source: string
  facebook_url: string
  instagram_url: string
  youtube_url: string
  bank_account_number: string
  bank_ifsc: string
  pickup_locations: string[]
  pickup_slots: PickupSchedule
  pickup_location_phones: PickupPhones
  cod_enabled: boolean
  lat: number | null
  lng: number | null
  location_name: string
  cover_photo_url: string | null
  photo_url: string | null
  pesticide_cert_url: string | null
  upi_qr_code_url: string | null
}

// Shrink large camera photos before upload so they stay quick on a 4G connection.
async function compressImage(file: File, maxPx = 800, quality = 0.7): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image()
    const blobUrl = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(blobUrl)
      const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.naturalWidth * scale)
      canvas.height = Math.round(img.naturalHeight * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) { resolve(file); return }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(
        (blob) => {
          if (!blob) { resolve(file); return }
          const name = file.name.replace(/\.[^.]+$/, '.jpg')
          resolve(new File([blob], name, { type: 'image/jpeg' }))
        },
        'image/jpeg',
        quality,
      )
    }
    img.onerror = () => { URL.revokeObjectURL(blobUrl); resolve(file) }
    img.src = blobUrl
  })
}

// `file` is a freshly picked image (preview is a blob URL we must revoke);
// `existingUrl` is a photo already saved on the farmer (edit mode). Display
// prefers the new file's preview, falling back to the existing URL.
type PhotoState = { file: File | null; preview: string; existingUrl: string | null }
const emptyPhoto = (url: string | null = null): PhotoState => ({ file: null, preview: '', existingUrl: url })
const photoDisplay = (p: PhotoState) => (p.file ? p.preview : p.existingUrl ?? '')

export function emptyFarmerInitial(): FarmerInitial {
  return {
    account_type: 'farmer', contact_person: '', how_we_aggregate: '',
    name: '', phone: '', village: '', district: '',
    method: 'natural', farm_size_acres: '', farming_since_year: '', story_quote: '',
    farm_address: '', upi_id: '', soil_organic_carbon: '', soil_ph: '', water_source: '',
    facebook_url: '', instagram_url: '', youtube_url: '',
    bank_account_number: '', bank_ifsc: '',
    pickup_locations: [], pickup_slots: {}, pickup_location_phones: {}, cod_enabled: false,
    lat: null, lng: null, location_name: '',
    cover_photo_url: null, photo_url: null, pesticide_cert_url: null, upi_qr_code_url: null,
  }
}

export default function ModeratorFarmerForm({
  mode,
  farmerId,
  initial,
  onCreated,
  onSaved,
  onCancel,
}: {
  mode: 'create' | 'edit'
  farmerId?: string
  initial: FarmerInitial
  onCreated?: (created: Created) => void
  onSaved?: () => void
  onCancel: () => void
}) {
  const [form, setForm] = useState({
    account_type: initial.account_type || 'farmer',
    contact_person: initial.contact_person, how_we_aggregate: initial.how_we_aggregate,
    name: initial.name, phone: initial.phone, village: initial.village, district: initial.district,
    method: initial.method, farm_size_acres: initial.farm_size_acres,
    farming_since_year: initial.farming_since_year, story_quote: initial.story_quote,
    farm_address: initial.farm_address, upi_id: initial.upi_id, soil_organic_carbon: initial.soil_organic_carbon,
    soil_ph: initial.soil_ph, water_source: initial.water_source,
    facebook_url: initial.facebook_url, instagram_url: initial.instagram_url, youtube_url: initial.youtube_url,
    bank_account_number: initial.bank_account_number, bank_ifsc: initial.bank_ifsc,
  })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [pickupLocations, setPickupLocations] = useState<string[]>(initial.pickup_locations)
  const [newPickup, setNewPickup] = useState('')
  const [schedule, setSchedule] = useState<PickupSchedule>(initial.pickup_slots)
  // Mirrors the farmer dashboard: a contact number per pickup point, since the
  // point is usually a shop rather than the farm.
  const [pickupPhones, setPickupPhones] = useState<PickupPhones>(
    normalizePickupPhones(initial.pickup_location_phones, initial.pickup_locations),
  )
  const [codEnabled, setCodEnabled] = useState(initial.cod_enabled)

  const [lat, setLat] = useState<number | null>(initial.lat)
  const [lng, setLng] = useState<number | null>(initial.lng)
  const [locationName, setLocationName] = useState(initial.location_name)
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState('')

  const [cover, setCover] = useState<PhotoState>(emptyPhoto(initial.cover_photo_url))
  const [avatar, setAvatar] = useState<PhotoState>(emptyPhoto(initial.photo_url))
  const [cert, setCert] = useState<PhotoState>(emptyPhoto(initial.pesticide_cert_url))

  const pickPhoto = (set: (p: PhotoState) => void, current: PhotoState) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) { setError('Please pick an image file.'); return }
    if (file.size > 8 * 1024 * 1024) { setError('Image is too large (max 8 MB).'); return }
    setError('')
    if (current.file && current.preview) URL.revokeObjectURL(current.preview)
    const compressed = await compressImage(file)
    // Picking a new image drops the previously saved URL (it'll be replaced).
    set({ file: compressed, preview: URL.createObjectURL(compressed), existingUrl: null })
  }
  const clearPhoto = (set: (p: PhotoState) => void, current: PhotoState) => () => {
    if (current.file && current.preview) URL.revokeObjectURL(current.preview)
    set(emptyPhoto(null))
  }

  // GPS and the search both end on the map, where the exact farm is confirmed.
  const [pin, setPin] = useState<PinStart | null>(null)
  // The real village of the saved point, not the word saved with it.
  const farmPlace = useSavedPlace(lat, lng, locationName, { village: form.village, farmer: form.name })
  const handleGPS = async () => {
    setLocating(true); setLocError('')
    const r = await locate()
    setLocating(false)
    if (r.ok) setPin(r.fix)
    else setLocError(gpsMessage(r.error, (en) => en))
  }

  // One-time signed upload link (security fix, 2026-11-04): the server puts it
  // in the farmer's folder when they are in this moderator's zone, or in the
  // moderator's onboarding folder for a farmer who has no account yet.
  const uploadPhoto = async (file: File, _folder: string, suffix: string): Promise<string | null> => {
    const kind = suffix === 'cover' ? 'cover' : suffix === 'avatar' ? 'profile' : 'certificate'
    const r = await uploadFarmImage(file, kind, mode === 'edit' ? farmerId ?? null : null)
    if (r.err) { setError(r.err); return null }
    return r.url
  }

  const addPickup = () => {
    const v = newPickup.trim()
    if (!v || pickupLocations.includes(v)) { setNewPickup(''); return }
    setPickupLocations((prev) => [...prev, v])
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

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setError('')
    setSubmitting(true)

    // Upload any freshly picked photos; existing photos keep their URL, cleared
    // ones resolve to null. Abort the whole save if an upload fails.
    const folder = mode === 'edit' && farmerId
      ? `farmer-${farmerId}`
      : `onboarding-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const resolve = async (p: PhotoState, suffix: string): Promise<{ url: string | null; failed: boolean }> => {
      if (!p.file) return { url: p.existingUrl, failed: false }
      const url = await uploadPhoto(p.file, folder, suffix)
      return { url, failed: url === null }
    }
    const [coverR, avatarR, certR] = await Promise.all([
      resolve(cover, 'cover'),
      resolve(avatar, 'avatar'),
      resolve(cert, 'pesticide-cert'),
    ])
    if (coverR.failed || avatarR.failed || certR.failed) {
      setSubmitting(false)
      return // error already set by uploadPhoto
    }

    // UPI ID / QR are no longer collected (2026-11-04: buyers pay through
    // Cashfree, payouts go to the bank details). Left out so an edit never
    // overwrites what is stored.
    const { upi_id: _dropUpi, ...formWithoutUpi } = form
    const payload = {
      ...formWithoutUpi,
      pickup_locations: pickupLocations,
      pickup_slots: normalizePickupSchedule(schedule, pickupLocations),
      pickup_location_phones: normalizePickupPhones(pickupPhones, pickupLocations),
      cod_enabled: codEnabled,
      cover_photo_url: coverR.url,
      photo_url: avatarR.url,
      pesticide_cert_url: certR.url,
      lat, lng,
      location_name: lat != null && lng != null ? (farmPlace.name || locationName || form.village) : null,
    }

    const url = mode === 'edit' && farmerId ? `/api/moderator/farmers/${farmerId}` : '/api/moderator/farmers'
    const method = mode === 'edit' ? 'PATCH' : 'POST'
    const r = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    }).catch(() => null)
    setSubmitting(false)
    if (!r) { setError('Network error.'); return }
    const json = await r.json().catch(() => ({}))
    if (!r.ok || !json?.farmer) { setError(json?.error ?? 'Could not save farmer.'); return }

    if (mode === 'edit') onSaved?.()
    else onCreated?.(json.farmer as Created)
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-gray-100 p-5 max-w-2xl space-y-4">
      {/* Account type. Create-only: an existing seller cannot be switched, since
          a farmer has no source farmers to attribute their harvests to and an
          aggregator's harvests would lose the attribution they carry. */}
      {mode === 'create' && (
        <div className="border border-green-200 bg-green-50 rounded-xl p-3">
          <p className="text-xs font-extrabold text-green-900 mb-2">Account type</p>
          <div className="flex gap-2">
            {(['farmer', 'aggregator'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setForm((f) => ({ ...f, account_type: t }))}
                className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold border-2 transition-colors ${
                  form.account_type === t
                    ? 'bg-green-700 text-white border-green-700'
                    : 'bg-white text-gray-600 border-gray-200'
                }`}
              >
                {t === 'farmer' ? '🌱 Farmer' : '🤝 Aggregator'}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-600 mt-2 leading-relaxed">
            {form.account_type === 'aggregator'
              ? 'Collects produce from other farmers. Every harvest must name the farmer it came from, and the method is fixed to organic.'
              : 'Grows and sells their own produce.'}
          </p>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <Field label={form.account_type === 'aggregator' ? 'Organisation name *' : 'Full name *'}>
          <input value={form.name} onChange={set('name')} required className={inputCls} autoFocus />
        </Field>
        {form.account_type === 'aggregator' && (
          <>
            <Field label="Person behind the organisation *">
              <input value={form.contact_person} onChange={set('contact_person')} required className={inputCls} />
            </Field>
            <Field label="How we aggregate">
              <textarea
                value={form.how_we_aggregate}
                onChange={set('how_we_aggregate')}
                rows={3}
                maxLength={800}
                className={inputCls}
              />
            </Field>
          </>
        )}
        <Field label="Phone (WhatsApp)">
          <input value={form.phone} onChange={set('phone')} placeholder="+91 94400 12345" className={inputCls} />
        </Field>
        <Field label="Village">
          <input value={form.village} onChange={set('village')} className={inputCls} />
        </Field>
        <Field label="District">
          <input value={form.district} onChange={set('district')} className={inputCls} />
        </Field>
        <Field label="Farming method">
          <select value={form.method} onChange={set('method')} className={inputCls}>
            <option value="natural">Natural (no chemicals)</option>
            <option value="organic">Organic (certified)</option>
            <option value="low_chemical">Semi Organic</option>
            <option value="chemical">Chemical</option>
            {form.account_type !== 'aggregator' && <option value="none">Does not farm (makes food or crafts)</option>}
          </select>
        </Field>
        <Field label="Farm size (acres)">
          <input value={form.farm_size_acres} onChange={set('farm_size_acres')} type="number" step="0.1" className={inputCls} />
        </Field>
        <Field label="Farming since (year)">
          <input value={form.farming_since_year} onChange={set('farming_since_year')} type="number" placeholder="2015" className={inputCls} />
        </Field>
        <Field label="Soil organic carbon (%)">
          <input value={form.soil_organic_carbon} onChange={set('soil_organic_carbon')} type="number" step="0.01" placeholder="e.g. 0.85" className={inputCls} />
        </Field>
        <Field label="Soil pH">
          <input value={form.soil_ph} onChange={set('soil_ph')} type="number" step="0.1" placeholder="e.g. 6.8" className={inputCls} />
        </Field>
        <Field label="Water source">
          <select value={form.water_source} onChange={set('water_source')} className={inputCls}>
            <option value="">Select a water source…</option>
            <option value="Borewell">Borewell</option>
            <option value="Open well">Open well</option>
            <option value="Rain-fed">Rain-fed</option>
            <option value="Canal">Canal</option>
            <option value="River">River</option>
            <option value="Pond / Tank">Pond / Tank</option>
          </select>
        </Field>
      </div>

      {/* Mirrors the farmer dashboard's "Your channels" block, so a moderator
          onboarding a farmer can capture these in the same sitting. */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Facebook">
          <input value={form.facebook_url} onChange={set('facebook_url')} type="url" inputMode="url" placeholder="facebook.com/yourfarm" className={inputCls} />
        </Field>
        <Field label="Instagram">
          <input value={form.instagram_url} onChange={set('instagram_url')} type="url" inputMode="url" placeholder="instagram.com/yourfarm" className={inputCls} />
        </Field>
        <Field label="YouTube">
          <input value={form.youtube_url} onChange={set('youtube_url')} type="url" inputMode="url" placeholder="youtube.com/@yourfarm" className={inputCls} />
        </Field>
      </div>

      <Field label="How we grow">
        <textarea value={form.story_quote} onChange={set('story_quote')} rows={3} className={inputCls} />
      </Field>

      {/* ── Farm location & photos — mirrors the farmer's own profile ── */}
      <div className="border-t border-gray-100 pt-4">
        <p className="text-sm font-extrabold text-green-800 mb-3">Farm location &amp; photos</p>

        <div>
          <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide block mb-1">Farm location (GPS)</span>
          <p className="text-[11px] text-gray-500 mb-2">Set the farm location so nearby buyers discover their harvests first.</p>
          {lat != null && lng != null ? (
            <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-xl px-4 py-3">
              <span className="min-w-0 break-words text-sm font-semibold text-green-800">
                ✓ 📍 {farmPlace.title ?? 'Location set'}
                {farmPlace.line && <span className="block text-xs font-normal">{farmPlace.line}</span>}
              </span>
              <span className="flex shrink-0 gap-4">
                <button type="button" onClick={() => setPin({ lat, lng, name: farmPlace.name || undefined })} className="text-xs text-green-700 underline font-semibold">Map</button>
                <button type="button" onClick={() => { setLat(null); setLng(null); setLocationName('') }} className="text-xs text-green-700 underline font-semibold">Change</button>
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleGPS()}
                disabled={locating}
                className="w-full flex items-center justify-center gap-2 bg-green-700 text-white font-bold py-3 rounded-xl text-sm active:bg-green-800 disabled:opacity-50"
              >
                {locating ? 'Getting location…' : '📍 Use GPS (most accurate)'}
              </button>
              <div className="flex items-center gap-2">
                <div className="flex-1 border-t border-gray-200" />
                <span className="text-[10px] text-gray-400 font-semibold">OR</span>
                <div className="flex-1 border-t border-gray-200" />
              </div>
              <LocationSearch
                placeholder="Village, town, street or place"
                onSelect={(la, ln, nm) => setPin({ lat: la, lng: ln, name: nm, zoom: 16 })}
              />
            </div>
          )}
          {pin && (
            <LocationPin
              farm
              start={pin}
              onClose={() => setPin(null)}
              onConfirm={(la, ln, nm) => { setLat(la); setLng(ln); setLocationName(nm); setLocError(''); setPin(null) }}
            />
          )}
          {locError && <p className="text-xs text-red-600 bg-red-50 rounded-xl px-3 py-2 mt-2">{locError}</p>}
        </div>

        <div className="grid md:grid-cols-2 gap-4 mt-4">
          <div>
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide block mb-1">Farm cover photo</span>
            <PhotoUpload preview={photoDisplay(cover)} onPick={pickPhoto(setCover, cover)} onClear={clearPhoto(setCover, cover)} aspectClass="aspect-[3/1]" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide block mb-1">Farmer photo</span>
            <PhotoUpload preview={photoDisplay(avatar)} onPick={pickPhoto(setAvatar, avatar)} onClear={clearPhoto(setAvatar, avatar)} aspectClass="aspect-square max-w-[120px]" />
          </div>
        </div>

        <div className="mt-4">
          <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide block mb-1">Pesticide-free / certification photo (optional)</span>
          <PhotoUpload preview={photoDisplay(cert)} onPick={pickPhoto(setCert, cert)} onClear={clearPhoto(setCert, cert)} aspectClass="aspect-[3/2] max-w-[200px]" />
        </div>
      </div>

      {/* ── Pickup & payout — mirrors the farmer's own profile ── */}
      <div className="border-t border-gray-100 pt-4">
        <p className="text-sm font-extrabold text-green-800 mb-3">Pickup &amp; payment</p>

        <Field label="Farm address (for pickup)">
          <textarea value={form.farm_address} onChange={set('farm_address')} rows={2} className={inputCls} placeholder="House / street, landmark, village" />
        </Field>

        <div className="mt-4">
          <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide block mb-1">Pickup locations &amp; timings</span>
          <p className="text-[11px] text-gray-500 mb-2">Add a pickup location, then set the days &amp; times buyers can collect from that spot.</p>
          <div className="flex gap-2">
            <input
              value={newPickup}
              onChange={(e) => setNewPickup(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPickup() } }}
              placeholder="e.g. Market road junction"
              className={inputCls}
            />
            <button type="button" onClick={addPickup} className="bg-green-700 text-white text-sm font-bold px-4 rounded-xl active:bg-green-800 whitespace-nowrap">Add</button>
          </div>

          {pickupLocations.length === 0 && (
            <p className="text-[11px] text-gray-400 italic mt-2">Add a pickup location to set its timings.</p>
          )}

          {/* Each pickup location carries its own pickup timings. */}
          <div className="space-y-4 mt-3">
            {pickupLocations.map((loc) => {
              const timings = schedule[loc] ?? []
              return (
                <div key={loc} className="border border-green-200 rounded-2xl overflow-hidden">
                  <div className="flex items-center justify-between bg-green-50 px-3 py-2.5 border-b border-green-100">
                    <span className="text-sm font-bold text-green-900 truncate">📍 {loc}</span>
                    <button type="button" onClick={() => removePickup(loc)} className="text-red-500 text-xs font-bold active:text-red-700 whitespace-nowrap">✕ Remove location</button>
                  </div>
                  <div className="p-3">
                    {/* Whom the buyer calls at THIS point — buyer-facing. */}
                    <div className="mb-3">
                      <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide block mb-1">
                        Contact number here (optional)
                      </label>
                      <div className="flex gap-2">
                        <span className="flex items-center px-3 bg-white border border-gray-200 rounded-xl text-sm text-gray-600 font-medium">+91</span>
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
                          placeholder="Shop / contact at this point"
                          className="flex-1 border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-gray-500 mt-1">Buyers see this number with the pickup address.</p>
                    </div>
                    <p className="text-[11px] text-gray-500 mb-2">Days &amp; times buyers can pick up from here.</p>
                    <div className="space-y-3">
                      {timings.map((slot, idx) => (
                        <div key={idx} className="border border-gray-200 rounded-xl p-3 bg-gray-50">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-bold text-gray-500">Timing {idx + 1}</span>
                            <button type="button" onClick={() => removeTiming(loc, idx)} className="text-red-500 text-xs font-bold active:text-red-700">✕ Remove</button>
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
                                <p className="text-[11px] text-gray-500 mb-1">From</p>
                                <input type="time" value={slot.time_from} onChange={(e) => setTimingTime(loc, idx, 'time_from', e.target.value)} className={inputCls} />
                              </div>
                              <div>
                                <p className="text-[11px] text-gray-500 mb-1">To</p>
                                <input type="time" value={slot.time_to} onChange={(e) => setTimingTime(loc, idx, 'time_to', e.target.value)} className={inputCls} />
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => addTiming(loc)} className="mt-2 text-sm font-bold text-green-700 active:text-green-900">+ Add timing</button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4 mt-4">
          <label className="flex items-center gap-2 mt-6">
            <input type="checkbox" checked={codEnabled} onChange={(e) => setCodEnabled(e.target.checked)} className="w-4 h-4 accent-green-700" />
            <span className="text-sm font-semibold text-gray-700">Accepts Cash on Delivery</span>
          </label>
        </div>

        <div className="grid md:grid-cols-2 gap-4 mt-4">
          <Field label="Bank account number">
            <input value={form.bank_account_number} onChange={set('bank_account_number')} inputMode="numeric" placeholder="Account number" className={inputCls} />
          </Field>
          <Field label="IFSC code">
            <input value={form.bank_ifsc} onChange={set('bank_ifsc')} placeholder="SBIN0001234" className={`${inputCls} uppercase`} />
          </Field>
        </div>

      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 font-semibold">{error}</p>
      )}

      <div className="flex gap-2 pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="bg-green-800 text-white text-sm font-bold px-5 py-3 rounded-xl active:bg-green-900 disabled:opacity-50"
        >
          {submitting ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Register farmer'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="bg-white border border-gray-200 text-gray-700 text-sm font-bold px-5 py-3 rounded-xl active:bg-gray-50"
        >
          Cancel
        </button>
      </div>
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

function PhotoUpload({
  preview,
  onPick,
  onClear,
  aspectClass,
}: {
  preview: string
  onPick: (e: React.ChangeEvent<HTMLInputElement>) => void
  onClear: () => void
  aspectClass: string
}) {
  if (preview) {
    return (
      <div className={`relative ${aspectClass} rounded-xl overflow-hidden border border-gray-200 bg-gray-50`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="" className="w-full h-full object-cover" />
        <button
          type="button"
          onClick={onClear}
          className="absolute top-2 right-2 bg-white/90 text-gray-700 rounded-full w-7 h-7 flex items-center justify-center text-sm font-bold shadow"
        >
          ×
        </button>
      </div>
    )
  }
  return (
    <label className="flex items-center justify-center gap-2 border-2 border-dashed border-green-300 rounded-xl py-4 px-2 text-green-700 text-xs font-bold cursor-pointer active:bg-green-50">
      <span>📷</span> Add photo
      <input type="file" accept="image/*" onChange={onPick} className="hidden" />
    </label>
  )
}
