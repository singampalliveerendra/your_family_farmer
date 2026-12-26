'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import PinMap from '@/components/PinMap'
import { BTN_PRIMARY, SheetHeader, TargetIcon } from '@/components/farmer/SellerParts'
import { useLang } from '@/lib/LanguageContext'
import { haversineKm } from '@/lib/location'
import { locate, WEAK_ACCURACY_M, type GpsError } from '@/lib/gps'
import { useBackToClose } from '@/lib/useBackToClose'

/* "Is this the exact place?" — after GPS or a search, the person moves the map
 * until the pin is on their house or farm, and confirms (owner, 2026-12-26).
 * The village name under the map comes from our own list (/api/places/near). */

export type PickedPlace = { name: string; te?: string; mandal: string; district: string }
export type PinStart = {
  lat: number
  lng: number
  /** The name picked in the search; kept while the pin stays close to it. */
  name?: string
  /** GPS only: how far out the phone says it may be, in metres. */
  accuracy?: number
  zoom?: number
}

export function gpsMessage(e: GpsError, L: (en: string, te: string) => string): string {
  if (e === 'denied') return L('Location is blocked. Allow location for this site in your phone, or search your place below.', 'లొకేషన్ అనుమతి లేదు. ఫోన్‌లో ఈ సైట్‌కు లొకేషన్ అనుమతించండి, లేదా కింద మీ ఊరు వెతకండి.')
  if (e === 'unsupported') return L('This device has no location. Search your place below.', 'ఈ ఫోన్‌లో లొకేషన్ లేదు. కింద మీ ఊరు వెతకండి.')
  return L('Could not get your location. Turn on location and try again, or search your place below.', 'మీ లొకేషన్ రాలేదు. లొకేషన్ ఆన్ చేసి మళ్లీ ప్రయత్నించండి, లేదా కింద మీ ఊరు వెతకండి.')
}

/** The village at a point. 3 decimals (~100 m) is plenty to name a village. */
export async function fetchPlaceNear(lat: number, lng: number): Promise<PickedPlace | null> {
  const r = await fetch(`/api/places/near?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}`).catch(() => null)
  const j = r?.ok ? await r.json().catch(() => null) : null
  return (j?.place ?? null) as PickedPlace | null
}

/** Closer than this to the searched place, its own name is kept. */
const KEEP_NAME_KM = 1.5

export default function LocationPin({ start, farm = false, onConfirm, onClose }: {
  start: PinStart
  /** Wording: a farm's pin, not a buyer's home. */
  farm?: boolean
  onConfirm: (lat: number, lng: number, name: string, place: PickedPlace | null) => void
  onClose: () => void
}) {
  const { L, lang } = useLang()
  useBackToClose(true, onClose)
  const [center, setCenter] = useState({ lat: start.lat, lng: start.lng })
  const [zoom, setZoom] = useState(start.zoom ?? 17)
  const [accuracy, setAccuracy] = useState(start.accuracy ?? null)
  const [picked, setPicked] = useState(start.name ? { name: start.name, lat: start.lat, lng: start.lng } : null)
  const [found, setFound] = useState<{ key: string; place: PickedPlace | null } | null>(null)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')

  const key = `${center.lat.toFixed(3)},${center.lng.toFixed(3)}`
  // Name the spot once the map has been still for a moment.
  useEffect(() => {
    let cancelled = false
    const t = setTimeout(() => {
      const [lat, lng] = key.split(',').map(Number)
      void fetchPlaceNear(lat, lng).then((place) => { if (!cancelled) setFound({ key, place }) })
    }, 350)
    return () => { cancelled = true; clearTimeout(t) }
  }, [key])

  const place = found?.key === key ? found.place : null
  const keep = picked && haversineKm(picked.lat, picked.lng, center.lat, center.lng) <= KEEP_NAME_KM ? picked.name : null
  const villageName = place ? (lang === 'te' && place.te ? place.te : place.name) : null
  const title = keep ?? villageName ?? (found?.key === key ? L('Selected place', 'ఎంచుకున్న స్థలం') : L('Finding the place…', 'స్థలం వెతుకుతోంది…'))
  const line = place ? [...new Set([keep && keep !== place.name ? villageName : null, place.mandal, place.district].filter(Boolean))].join(', ') : ''

  const moved = useCallback((c: { lat: number; lng: number }) => { setCenter(c); setAccuracy(null) }, [])

  const busy = useRef(false)
  const goToGps = async () => {
    if (busy.current) return
    busy.current = true
    setLocating(true)
    setError('')
    const r = await locate()
    busy.current = false
    setLocating(false)
    if (!r.ok) { setError(gpsMessage(r.error, L)); return }
    setPicked(null)
    setCenter({ lat: r.fix.lat, lng: r.fix.lng })
    setAccuracy(r.fix.accuracy)
    setZoom(17)
  }

  const confirm = async () => {
    // Confirmed before the name arrived: fetch it now, so no one is saved as "Selected place".
    const p = found?.key === key ? found.place : await fetchPlaceNear(center.lat, center.lng)
    onConfirm(center.lat, center.lng, keep ?? p?.name ?? L('My location', 'నా లొకేషన్'), p)
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={farm ? L('Farm location', 'పొలం లొకేషన్') : L('Your location', 'మీ లొకేషన్')} className="fixed inset-0 z-[140] flex justify-center bg-black/50">
      <div className="flex h-full w-full max-w-lg flex-col bg-gg-surface text-gg-primary">
        <SheetHeader
          title={farm ? L('Put the pin on your farm', 'పిన్‌ను మీ పొలంపై ఉంచండి') : L('Put the pin on your place', 'పిన్‌ను మీ స్థలంపై ఉంచండి')}
          note={L('Move the map to the exact place.', 'ఖచ్చితమైన స్థలానికి మ్యాప్‌ను జరపండి.')}
          onClose={onClose}
        />
        <div className="relative min-h-[180px] flex-1">
          <PinMap center={center} zoom={zoom} onCenter={moved} onZoom={setZoom} />
          <button type="button" onClick={() => void goToGps()} disabled={locating} className="absolute bottom-3 left-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gg-line bg-white px-3.5 text-[14px] font-semibold shadow-sm active:bg-gg-surface-low disabled:opacity-60">
            <TargetIcon /> {locating ? L('Getting location…', 'లొకేషన్ తెస్తోంది…') : L('My location', 'నా లొకేషన్')}
          </button>
        </div>
        <div className="space-y-3 border-t border-gg-line bg-white px-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] pt-3.5">
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-[13px] font-medium leading-snug text-red-800">{error}</p>}
          {accuracy !== null && accuracy > WEAK_ACCURACY_M && (
            <p role="status" className="rounded-xl bg-gg-warn-bg px-3 py-2.5 text-[13px] font-medium leading-snug text-gg-on-warn-bg">
              {accuracy >= 1000
                ? L(`GPS is weak here and may be ${Math.round(accuracy / 1000)} km out. Please move the map to the right place.`, `ఇక్కడ GPS బలహీనంగా ఉంది, ${Math.round(accuracy / 1000)} కి.మీ. తేడా ఉండవచ్చు. మ్యాప్‌ను సరైన స్థలానికి జరపండి.`)
                : L(`GPS is weak here and may be ${Math.round(accuracy / 10) * 10} m out. Please check the pin.`, `ఇక్కడ GPS బలహీనంగా ఉంది, ${Math.round(accuracy / 10) * 10} మీ. తేడా ఉండవచ్చు. పిన్ సరిచూడండి.`)}
            </p>
          )}
          <div aria-live="polite" className="min-h-[44px]">
            <p className="break-words text-[17px] font-semibold leading-snug">{title}</p>
            {line && <p className="mt-0.5 text-[14px] leading-snug text-gg-muted">{line}</p>}
          </div>
          <button type="button" onClick={() => void confirm()} className={`${BTN_PRIMARY} w-full`}>{L('Confirm location', 'లొకేషన్ నిర్ధారించండి')}</button>
        </div>
      </div>
    </div>
  )
}
