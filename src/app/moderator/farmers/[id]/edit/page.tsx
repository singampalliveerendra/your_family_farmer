'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import ModeratorShell, { useModeratorAuth } from '../../../ModeratorShell'
import ModeratorFarmerForm, { type FarmerInitial } from '@/components/moderator/ModeratorFarmerForm'
import { DeliverySettingsCard } from '@/components/DeliverySettings'
import SourceFarmersManager from '@/components/SourceFarmersManager'
import { farmSizeLabel, NO_FARM, ORG_TYPE_CHOICES, PROOF_LABELS, type ProofType } from '@/lib/sellerSignup'
import { normalizePickupSchedule, normalizePickupPhones } from '@/lib/pickup-slots'

// Raw farmer row from GET /api/moderator/farmers/[id].
type FarmerRow = {
  id: string
  slug: string
  name: string | null
  phone: string | null
  village: string | null
  district: string | null
  method: string | null
  story_quote: string | null
  farm_size_acres: number | null
  farming_since_year: number | null
  farm_address: string | null
  soil_organic_carbon: number | null
  soil_ph: number | null
  water_source: string | null
  facebook_url: string | null
  instagram_url: string | null
  youtube_url: string | null
  upi_id: string | null
  cod_enabled: boolean | null
  bank_account_number: string | null
  bank_ifsc: string | null
  pickup_locations: string[] | null
  pickup_slots: unknown
  pickup_location_phones: unknown
  cover_photo_url: string | null
  photo_url: string | null
  pesticide_cert_url: string | null
  upi_qr_code_url: string | null
  lat: number | null
  lng: number | null
  location_name: string | null
  // Aggregators are farmers rows with account_type = 'aggregator'; absent on
  // every ordinary farmer, so optional.
  account_type?: string | null
  approval_status?: string | null
  contact_person?: string | null
  how_we_aggregate?: string | null
  // Given on the registration slides.
  farm_size_range?: string | null
  org_type?: string | null
  business_proof_type?: string | null
  business_proof_no?: string | null
  business_cert_url?: string | null
}

const str = (v: string | number | null | undefined) => (v == null ? '' : String(v))

function toInitial(f: FarmerRow): FarmerInitial {
  return {
    name: str(f.name),
    phone: str(f.phone),
    village: str(f.village),
    district: str(f.district),
    method: f.method || NO_FARM,
    farm_size_acres: str(f.farm_size_acres),
    farming_since_year: str(f.farming_since_year),
    story_quote: str(f.story_quote),
    farm_address: str(f.farm_address),
    upi_id: str(f.upi_id),
    soil_organic_carbon: str(f.soil_organic_carbon),
    soil_ph: str(f.soil_ph),
    water_source: str(f.water_source),
    facebook_url: str(f.facebook_url),
    instagram_url: str(f.instagram_url),
    youtube_url: str(f.youtube_url),
    bank_account_number: str(f.bank_account_number),
    bank_ifsc: str(f.bank_ifsc),
    pickup_locations: Array.isArray(f.pickup_locations) ? f.pickup_locations : [],
    pickup_slots: normalizePickupSchedule(
      f.pickup_slots,
      Array.isArray(f.pickup_locations) ? f.pickup_locations : [],
    ),
    pickup_location_phones: normalizePickupPhones(
      f.pickup_location_phones,
      Array.isArray(f.pickup_locations) ? f.pickup_locations : [],
    ),
    cod_enabled: f.cod_enabled === true,
    lat: typeof f.lat === 'number' ? f.lat : null,
    lng: typeof f.lng === 'number' ? f.lng : null,
    location_name: str(f.location_name),
    cover_photo_url: f.cover_photo_url ?? null,
    photo_url: f.photo_url ?? null,
    pesticide_cert_url: f.pesticide_cert_url ?? null,
    upi_qr_code_url: f.upi_qr_code_url ?? null,
    account_type: str(f.account_type) || 'farmer',
    contact_person: str(f.contact_person),
    how_we_aggregate: str(f.how_we_aggregate),
  }
}

export default function EditFarmerPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const id = params?.id
  const { zone, checked } = useModeratorAuth()
  const [farmer, setFarmer] = useState<FarmerRow | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    const r = await fetch(`/api/moderator/farmers/${id}`, { credentials: 'same-origin' }).catch(() => null)
    setLoading(false)
    if (!r) { setError('Network error.'); return }
    const json = await r.json().catch(() => ({}))
    if (!r.ok) { setError(json?.error ?? 'Could not load farmer.'); return }
    setFarmer(json.farmer as FarmerRow)
  }, [id])

  useEffect(() => { if (checked && zone) void load() }, [checked, zone, load])

  if (!checked || !zone) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-green-700 border-t-transparent rounded-full animate-spin" />
      </main>
    )
  }

  return (
    <ModeratorShell
      title="Edit farmer profile"
      subtitle={farmer?.name ? `Editing ${farmer.name}` : 'Update an existing farmer'}
      zone={zone}
    >
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-2 text-sm font-semibold mb-4">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-gray-400 py-10 text-center">Loading…</p>
      ) : farmer ? (
        <>
          {/* This farmer's Order Report — the same one they see, for payments. */}
          <Link
            href={`/moderator/order-report?farmer=${farmer.id}`}
            className="inline-flex items-center gap-2 mb-4 bg-white border border-green-700 text-green-800 text-sm font-bold px-4 py-2.5 rounded-xl active:bg-green-50"
          >
            📊 Order report for {farmer.name}
          </Link>
          <FromRegistration f={farmer} />
          <ModeratorFarmerForm
            mode="edit"
            farmerId={farmer.id}
            initial={toInitial(farmer)}
            onSaved={() => router.push('/moderator/farmers')}
            onCancel={() => router.push('/moderator/farmers')}
          />

          {/* The farmer's delivery settings (2026-11-27) — the same editor the
              farmer has in their profile; every produce uses them. */}
          <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-4">
            <DeliverySettingsCard endpoint={`/api/moderator/farmers/${farmer.id}/delivery-settings`} L={(en) => en} />
          </div>

          {/* Full CRUD over the aggregator's source-farmer list — the same
              component and the same server-side rules the aggregator gets, per
              the farmer↔moderator parity rule. */}
          {farmer.account_type === 'aggregator' && (
            <div className="mt-6">
              <SourceFarmersManager
                endpoint="/api/moderator/source-farmers"
                aggregatorId={farmer.id}
              />
            </div>
          )}
        </>
      ) : !error ? (
        <p className="text-sm text-gray-400 py-10 text-center">Farmer not found.</p>
      ) : null}
    </ModeratorShell>
  )
}

/** What was tapped at registration and has no box on the form below, such as
 *  the business proof the moderator checks. */
function FromRegistration({ f }: { f: FarmerRow }) {
  const proof = [PROOF_LABELS[f.business_proof_type as ProofType], f.business_proof_no].filter(Boolean).join(' · ')
  const rows: Array<[string, string | undefined]> = [
    ['Type', ORG_TYPE_CHOICES.find((o) => o.key === f.org_type)?.en],
    ['Farm size', f.farm_size_acres ? undefined : farmSizeLabel(f.farm_size_range)?.en],
    ['Business proof', proof || (f.business_cert_url ? 'Photo only' : undefined)],
  ]
  const filled = rows.filter(([, v]) => v)
  if (!filled.length) return null
  return (
    <div className="mb-4 rounded-2xl border border-gray-200 bg-white p-4 text-sm">
      <p className="font-extrabold text-green-800">From registration</p>
      <dl className="mt-2 space-y-1">
        {filled.map(([k, v]) => <div key={k} className="flex gap-3"><dt className="w-28 flex-shrink-0 text-gray-500">{k}</dt><dd className="min-w-0 break-words font-semibold text-gray-900">{v}</dd></div>)}
      </dl>
      {f.business_cert_url && <a href={f.business_cert_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-[44px] items-center font-bold text-green-700 underline">Open the proof photo</a>}
    </div>
  )
}
