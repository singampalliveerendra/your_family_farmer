import { NextRequest, NextResponse } from 'next/server'
import { findPlaces } from '@/lib/places'
import { rateLimit } from '@/lib/rate-limit'

export const runtime = 'nodejs'

// GET ?q=pentapadu&lat=16.8&lng=81.5 — cities, towns, villages and city areas
// of AP and Telangana by name (src/lib/places.ts). lat/lng are optional, rough
// (one decimal, ~10 km) and only decide which same-named village comes first.
export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!rateLimit(`places:${ip}`, 240, 60_000)) return NextResponse.json({ places: [] }, { status: 429 })
  const p = req.nextUrl.searchParams
  const lat = Number(p.get('lat') || NaN), lng = Number(p.get('lng') || NaN)
  const near = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
  return NextResponse.json(
    { places: findPlaces(p.get('q') ?? '', near) },
    { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } },
  )
}
