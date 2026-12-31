import { NextRequest, NextResponse } from 'next/server'
import { isNotSetUp } from '@/lib/accountDeletion'
import { groupReports, isReportTarget, isUuid, REPORT_TARGETS, type ReportRow } from '@/lib/contentReports'
import { loadTargets, setTargetVisible, type TargetInfo } from '@/lib/contentReportsServer'
import { getModeratorId, getModeratorZone, isModeratorRequest } from '@/lib/moderator-session'
import { svc } from '@/lib/sellerAuth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NOT_READY = 'Reported content is not set up on this server yet (content-reports-migration.sql).'
const COLUMNS = 'target_type, target_id, reason, details, status, created_at, handled_at'

// GET: what people reported in this moderator's zone. All open ones, and the
// last 100 finished. Several reports of the same thing come as one entry.
export async function GET(req: NextRequest) {
  if (!isModeratorRequest(req)) return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  const zone = getModeratorZone(req)
  const supabase = svc()
  const inZone = () => supabase.from('content_reports').select(COLUMNS).or(`region_slug.is.null,region_slug.eq.${zone}`)
  const [open, done] = await Promise.all([
    inZone().eq('status', 'pending').order('created_at', { ascending: false }).limit(500),
    inZone().neq('status', 'pending').order('handled_at', { ascending: false }).limit(100),
  ])
  const failed = open.error ?? done.error
  if (failed) {
    if (isNotSetUp(failed)) return NextResponse.json({ error: NOT_READY }, { status: 503 })
    console.error('[YFF content-reports] list failed:', failed.message)
    return NextResponse.json({ error: 'Could not load the reports.' }, { status: 500 })
  }

  const groups = groupReports([...(open.data ?? []), ...(done.data ?? [])] as ReportRow[])
  try {
    const found = new Map<string, TargetInfo>()
    await Promise.all(REPORT_TARGETS.map(async (type) => {
      const ids = [...new Set(groups.filter((g) => g.type === type).map((g) => g.id))]
      for (const [id, info] of await loadTargets(supabase, type, ids)) found.set(`${type}:${id}`, info)
    }))
    return NextResponse.json(
      { items: groups.map((g) => ({ ...g, target: found.get(`${g.type}:${g.id}`) ?? null })) },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    console.error('[YFF content-reports] lookup failed:', (e as Error).message)
    return NextResponse.json({ error: 'Could not load the reports.' }, { status: 500 })
  }
}

// POST { type, id, action }
//   hide → take the product or review off the shop, close its reports
//   keep → nothing wrong with it (or a seller was spoken to), close its reports
//   show → put a hidden review back
export async function POST(req: NextRequest) {
  if (!isModeratorRequest(req)) return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const { type, id, action } = b
  if (!isReportTarget(type) || !isUuid(id) || (action !== 'hide' && action !== 'keep' && action !== 'show')) {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }

  const zone = getModeratorZone(req)
  const supabase = svc()
  let target: TargetInfo | undefined
  try {
    target = (await loadTargets(supabase, type, [id])).get(id)
  } catch {
    return NextResponse.json({ error: 'Could not load it. Please try again.' }, { status: 500 })
  }
  // Same rule as every moderator page: only sellers of your own zone.
  if (target && target.region_slug !== null && target.region_slug !== zone) {
    return NextResponse.json({ error: 'Not found in your zone.' }, { status: 404 })
  }

  if (action !== 'keep') {
    if (!target) return NextResponse.json({ error: 'This no longer exists. Press "Nothing wrong" to close the report.' }, { status: 404 })
    if (type === 'seller') return NextResponse.json({ error: 'A seller cannot be hidden here. Hide their products instead.' }, { status: 400 })
    const problem = await setTargetVisible(supabase, type, id, action === 'show')
    if (problem) return NextResponse.json({ error: problem }, { status: 400 })
  }

  const { data: closed, error } = await supabase.from('content_reports')
    .update({ status: action === 'hide' ? 'hidden' : 'kept', handled_at: new Date().toISOString(), handled_by: getModeratorId(req) })
    .eq('target_type', type).eq('target_id', id).eq('status', action === 'show' ? 'hidden' : 'pending')
    .or(`region_slug.is.null,region_slug.eq.${zone}`)
    .select('id')
  if (error) {
    console.error('[YFF content-reports] close failed:', error.message)
    return NextResponse.json({ error: isNotSetUp(error) ? NOT_READY : 'Could not close the report. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, closed: closed?.length ?? 0 })
}
