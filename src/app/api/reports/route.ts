import { NextRequest, NextResponse } from 'next/server'
import { isNotSetUp } from '@/lib/accountDeletion'
import { parseReport } from '@/lib/contentReports'
import { loadTargets } from '@/lib/contentReportsServer'
import { rateLimit } from '@/lib/rate-limit'
import { svc } from '@/lib/sellerAuth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/reports  { type, id, reason, details? }
//
// Anyone may report a product, a seller or a review, logged in or not. Nothing
// about the person who reports is stored. A moderator of the seller's zone sees
// it under "Reported content"; nothing is hidden by the report itself, so a
// rival cannot take a farmer's produce down by pressing it.
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!rateLimit(`report:${ip}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many reports. Please try again later.' }, { status: 429 })
  }
  const report = parseReport(await req.json().catch(() => null))
  if (!report) return NextResponse.json({ error: 'Please choose a reason.' }, { status: 400 })

  const supabase = svc()
  let target
  try {
    target = (await loadTargets(supabase, report.type, [report.id])).get(report.id)
  } catch (e) {
    console.error('[YFF reports] lookup failed:', (e as Error).message)
    return NextResponse.json({ error: 'Could not send. Please try again.' }, { status: 500 })
  }
  if (!target) return NextResponse.json({ error: 'This is no longer in the app.' }, { status: 404 })

  const { error } = await supabase.from('content_reports').insert({
    target_type: report.type, target_id: report.id, region_slug: target.region_slug, reason: report.reason, details: report.details,
  })
  if (error) {
    console.error('[YFF reports] insert failed:', error.message)
    if (isNotSetUp(error)) return NextResponse.json({ error: 'Reporting is not set up yet. Please contact support.' }, { status: 503 })
    return NextResponse.json({ error: 'Could not send. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
