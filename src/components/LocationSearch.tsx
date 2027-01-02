'use client'

import { useState, useRef, useEffect } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { haversineKm, searchPlaces } from '@/lib/location'

/* Any place in Andhra Pradesh and Telangana (owner, 2026-12-26), from three
 * sources, quickest first:
 *   1. the built-in towns — instantly, even with no network;
 *   2. our own list of ~77,000 cities, towns, villages and city areas, with
 *      mandal and district (/api/places/search);
 *   3. OpenStreetMap's search, for streets, colonies, temples, shops, stations. */

export type Suggestion = {
  name: string
  subtitle: string
  lat: number
  lng: number
  te?: string
}

// AP + Telangana bbox: min_lon,min_lat,max_lon,max_lat
const BBOX = '76.0,12.0,85.5,20.5'
const ALLOWED_STATES = ['andhra pradesh', 'telangana']
const STATE_NAME = { AP: 'Andhra Pradesh', TG: 'Telangana' } as const
const MAX_SHOWN = 15

const noMandal = (s: string) => s.replace(/\s+(mandal|district)$/i, '')

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parsePhoton(data: any): Suggestion[] {
  const results: Suggestion[] = []
  for (const feature of data?.features ?? []) {
    const p = feature?.properties ?? {}
    const [lng, lat]: [number, number] = feature?.geometry?.coordinates ?? [0, 0]
    if (!lat || !lng) continue
    const state = String(p.state ?? '').toLowerCase()
    if (state && !ALLOWED_STATES.some((s) => state.includes(s))) continue
    // Borders of a mandal or district are areas, not a place to stand on.
    if (p.osm_value === 'administrative') continue
    const name = String(p.name || (p.street && p.housenumber ? `${p.housenumber}, ${p.street}` : p.street) || p.city || p.county || '').trim()
    if (!name) continue
    const parts = [p.street, p.locality, p.district, p.city, p.county, p.postcode]
      .filter((x): x is string => typeof x === 'string' && !!x.trim())
      .map(noMandal)
    const subtitle = [...new Set(parts)].filter((x) => x.toLowerCase() !== name.toLowerCase()).slice(0, 4).join(', ')
    results.push({ name, subtitle: subtitle || String(p.state ?? ''), lat, lng })
  }
  return results
}

export function localSuggestions(q: string): Suggestion[] {
  return searchPlaces(q).map((p) => ({ name: p.name, subtitle: STATE_NAME[p.state], lat: p.lat, lng: p.lng }))
}

/** One list, in order. The same name again is dropped only when it is the same
 *  PLACE (under 3 km apart): villages often share a name, and hiding the second
 *  one sent people to the wrong Pentapadu. */
export function mergeSuggestions(...lists: Suggestion[][]): Suggestion[] {
  const out: Suggestion[] = []
  for (const s of lists.flat()) {
    const same = out.some((o) => o.name.toLowerCase() === s.name.toLowerCase() && haversineKm(o.lat, o.lng, s.lat, s.lng) < 3)
    if (!same) out.push(s)
  }
  return out.slice(0, MAX_SHOWN)
}

/** The search's own abort plus an 8 s limit: a hanging answer on slow 4G must
 *  not keep the spinner going. (AbortSignal.any is missing on older phones.) */
function withTimeout(signal: AbortSignal): AbortSignal {
  const ctrl = new AbortController()
  const stop = () => ctrl.abort()
  if (signal.aborted) stop()
  signal.addEventListener('abort', stop, { once: true })
  setTimeout(stop, 8000)
  return ctrl.signal
}

type Near = { lat: number; lng: number } | null

async function fetchVillages(q: string, near: Near, signal: AbortSignal): Promise<Suggestion[]> {
  const params = new URLSearchParams({ q })
  // Roughly where the person is (~10 km), only to put the nearest first.
  if (near) { params.set('lat', near.lat.toFixed(1)); params.set('lng', near.lng.toFixed(1)) }
  const res = await fetch(`/api/places/search?${params}`, { signal: withTimeout(signal) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const j = (await res.json()) as { places?: Array<{ name: string; te: string; lat: number; lng: number; mandal: string; district: string; state: 'AP' | 'TG' }> }
  return (j.places ?? []).map((p) => ({
    name: p.name,
    te: p.te || undefined,
    subtitle: [...new Set([p.mandal, p.district, STATE_NAME[p.state]].filter(Boolean))].join(', '),
    lat: p.lat,
    lng: p.lng,
  }))
}

async function fetchStreets(q: string, near: Near, signal: AbortSignal): Promise<Suggestion[]> {
  const url = new URL('https://photon.komoot.io/api/')
  url.searchParams.set('q', q)
  url.searchParams.set('limit', '10')
  url.searchParams.set('bbox', BBOX)
  url.searchParams.set('lang', 'en')
  if (near) { url.searchParams.set('lat', near.lat.toFixed(1)); url.searchParams.set('lon', near.lng.toFixed(1)) }
  const res = await fetch(url.toString(), { signal: withTimeout(signal) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return parsePhoton(await res.json())
}

export default function LocationSearch({
  placeholder,
  onSelect,
  initialValue = '',
  shop = false,
  near = null,
}: {
  placeholder?: string
  onSelect: (lat: number, lng: number, name: string) => void
  initialValue?: string
  /** The shop look (the seller's own profile). */
  shop?: boolean
  /** Roughly where the person is: the nearest of same-named villages comes first. */
  near?: Near
}) {
  const { L, lang } = useLang()
  const placeholderText = placeholder ?? L('Search village, town, street or place', 'ఊరు, పట్టణం, వీధి వెతకండి')
  const [query, setQuery]             = useState(initialValue)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [loading, setLoading]         = useState(false)
  const [showDrop, setShowDrop]       = useState(false)
  const [noResults, setNoResults]     = useState(false)
  const [dropUp, setDropUp]           = useState(false)
  const abortRef     = useRef<AbortController | null>(null)
  const timerRef     = useRef<ReturnType<typeof setTimeout> | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef     = useRef<HTMLInputElement>(null)

  const doSearch = async (q: string) => {
    abortRef.current?.abort()
    const clean = q.trim()
    if (clean.length < 2) {
      setSuggestions([])
      setNoResults(false)
      setLoading(false)
      setShowDrop(false)
      return
    }
    const ctrl = new AbortController()
    abortRef.current = ctrl
    // Built-in towns show at once; villages and streets join as they answer.
    const local = localSuggestions(clean)
    setSuggestions(local)
    setShowDrop(true)
    setLoading(true)
    setNoResults(false)
    let villages: Suggestion[] | null = null
    let streets: Suggestion[] = []
    const show = () => {
      if (ctrl.signal.aborted) return
      // Our own list already holds the built-in towns, with their district.
      setSuggestions(mergeSuggestions(villages ?? local, streets))
    }
    await Promise.all([
      fetchVillages(clean, near, ctrl.signal).then((r) => { villages = r.length ? r : null; show() }).catch(() => {}),
      fetchStreets(clean, near, ctrl.signal).then((r) => { streets = r; show() }).catch(() => {}),
    ])
    // A newer search took over: its own answers decide.
    if (ctrl.signal.aborted) return
    setNoResults(mergeSuggestions(villages ?? local, streets).length === 0)
    setLoading(false)
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setQuery(val)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => doSearch(val), 350)
    if (val.trim().length < 2) {
      setSuggestions([])
      setNoResults(false)
      setShowDrop(false)
    }
  }

  const handleSelect = (s: Suggestion) => {
    setQuery(s.name)
    setSuggestions([])
    setShowDrop(false)
    setNoResults(false)
    inputRef.current?.blur() // or the phone's keyboard covers what comes next
    onSelect(s.lat, s.lng, s.name)
  }

  const handleClear = () => {
    setQuery('')
    setSuggestions([])
    setShowDrop(false)
    setNoResults(false)
    abortRef.current?.abort()
  }

  // Open the list upward when there is no room below the input: the keyboard is
  // up, or the box sits at the bottom of a sheet. Measured each time it opens.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      if (!inputRef.current) return
      const rect = inputRef.current.getBoundingClientRect()
      // Pixels available between the bottom of the input and the top of the keyboard
      const spaceBelow = vv.height + vv.offsetTop - rect.bottom
      setDropUp(spaceBelow < 220)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [showDrop])

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDrop(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => () => { abortRef.current?.abort() }, [])

  return (
    <div ref={containerRef} className="relative">
      {/* Input */}
      <div className="relative">
        <svg
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          width="17" height="17" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.35-4.35" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleChange}
          onFocus={() => { if (suggestions.length > 0) setShowDrop(true) }}
          placeholder={placeholderText}
          autoComplete="off"
          spellCheck={false}
          className={`w-full rounded-xl pl-9 pr-9 py-3 text-base focus:outline-none ${shop ? 'min-h-[48px] border border-gg-line bg-gg-surface text-gg-primary placeholder:text-gg-muted/60 focus:border-gg-primary' : 'border-2 border-gray-200 bg-white focus:border-green-500'}`}
        />
        {loading && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
            <span className="animate-spin inline-block w-4 h-4 border-2 border-green-600 border-t-transparent rounded-full" />
          </span>
        )}
        {!loading && query && (
          <button
            type="button"
            onMouseDown={(e) => { e.preventDefault(); handleClear() }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 text-xl leading-none"
            aria-label={L('Clear', 'తొలగించు')}
          >
            ×
          </button>
        )}
      </div>

      {/* Suggestions dropdown */}
      {showDrop && suggestions.length > 0 && (
        <div className={`absolute z-30 left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden max-h-64 overflow-y-auto ${dropUp ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
          {suggestions.map((s, i) => (
            <button
              key={i}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleSelect(s) }}
              className="w-full text-left px-4 py-3 hover:bg-green-50 active:bg-green-100 border-b border-gray-100 last:border-0"
            >
              <p className="font-semibold text-[15px] text-gray-900 leading-snug">{lang === 'te' && s.te ? s.te : s.name}</p>
              {s.subtitle && (
                <p className="text-[13px] text-gray-600 mt-0.5">{lang === 'te' && s.te ? `${s.name} · ` : ''}{s.subtitle}</p>
              )}
            </button>
          ))}
        </div>
      )}

      {/* No results */}
      {showDrop && noResults && !loading && (
        <div className={`absolute z-30 left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-xl px-4 py-4 text-center ${dropUp ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
          <p className="text-sm font-semibold text-gray-600">
            {L('No results', 'ఫలితాలు లేవు')}
          </p>
          <p className="text-[13px] text-gray-600 mt-1 leading-snug">
            {L('Try another spelling, or a nearby village.', 'వేరే స్పెల్లింగ్ లేదా పక్క ఊరు వెతకండి.')}
          </p>
        </div>
      )}
    </div>
  )
}
