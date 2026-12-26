import { NextRequest, NextResponse } from 'next/server'
import { placeNear } from '@/lib/places'
import { rateLimit } from '@/lib/rate-limit'

export const runtime = 'nodejs'

// GET ?lat=17.791&lng=83.127 — the village or city area at a point, answered
// from our own list: a buyer's or farmer's position goes to no other company.
export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!rateLimit(`places:${ip}`, 240, 60_000)) return NextResponse.json({ place: null }, { status: 429 })
  const p = req.nextUrl.searchParams
  const place = placeNear(Number(p.get('lat') || NaN), Number(p.get('lng') || NaN))
  return NextResponse.json({ place }, { headers: { 'Cache-Control': 'private, max-age=3600' } })
}
