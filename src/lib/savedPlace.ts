'use client'

import { useEffect, useState } from 'react'
import { fetchPlaceNear, type PickedPlace } from '@/components/LocationPin'

/* The name shown for a farm point that is already saved (2026-12-26). The old
 * GPS button never looked up the place: it saved the profile's village, or just
 * the word "Farm". So the point itself decides, not the saved word. */

/** Words the app itself once wrote when it did not know the place. */
const NOT_A_PLACE = new Set(['farm', 'my farm', 'my location', 'selected place', 'location set', 'పొలం', 'నా లొకేషన్', 'ఎంచుకున్న స్థలం'])
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()

/** The saved name when it can be trusted, else null. */
export function trustedName(saved: string, place: PickedPlace | null, own: { village?: string; farmer?: string }): string | null {
  const s = norm(saved)
  if (!s || NOT_A_PLACE.has(s) || s === norm(own.farmer)) return null
  // The old button copied the profile's village, wherever the phone really was.
  if (place && s === norm(own.village)) {
    const here = [place.name, place.te, place.mandal, place.district].map(norm)
    if (!here.includes(s)) return null
  }
  return saved.trim()
}

export type SavedPlace = {
  /** To show: null while it is not known yet. */
  title: string | null
  /** "Mandal, District" under the title. */
  line: string
  /** To save and to open the map with (always the English village name). */
  name: string
}

export function describeSavedPlace(saved: string, place: PickedPlace | null, own: { village?: string; farmer?: string }, lang: string): SavedPlace {
  const kept = trustedName(saved, place, own)
  if (!place) return { title: kept, line: '', name: kept ?? '' }
  const village = lang === 'te' && place.te ? place.te : place.name
  const same = !kept || norm(kept) === norm(place.name) || norm(kept) === norm(place.te)
  const title = same ? village : kept
  const line = [...new Set([same ? '' : village, place.mandal, place.district])].filter((p) => p && norm(p) !== norm(title)).join(', ')
  return { title, line, name: kept ?? place.name }
}

export function useSavedPlace(lat: number | null, lng: number | null, saved: string, own: { village?: string; farmer?: string }, lang = 'en'): SavedPlace {
  const [found, setFound] = useState<{ key: string; place: PickedPlace | null } | null>(null)
  const key = lat != null && lng != null ? `${lat},${lng}` : ''
  useEffect(() => {
    if (!key) return
    let cancelled = false
    const [la, ln] = key.split(',').map(Number)
    void fetchPlaceNear(la, ln).then((place) => { if (!cancelled) setFound({ key, place }) })
    return () => { cancelled = true }
  }, [key])
  return describeSavedPlace(saved, found?.key === key ? found.place : null, own, lang)
}
