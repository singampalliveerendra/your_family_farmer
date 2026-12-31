/* "Report" on a product, a seller's page or a review (Google Play's rule for
 * apps where people post). Shared by the sheet, the API and the moderator page.
 * Pure: no database here. */

export const REPORT_TARGETS = ['product', 'seller', 'farm_review', 'product_review'] as const
export type ReportTarget = (typeof REPORT_TARGETS)[number]

export const REPORT_REASONS = [
  { value: 'false_info', en: 'Wrong or false information', te: 'తప్పు సమాచారం' },
  { value: 'abusive', en: 'Bad or hurtful words or photos', te: 'చెడు మాటలు లేదా ఫోటోలు' },
  { value: 'not_allowed', en: 'Unsafe or not allowed to sell', te: 'ప్రమాదకరం లేదా అమ్మకూడనిది' },
  { value: 'fake', en: 'Fake or spam', te: 'నకిలీ లేదా స్పామ్' },
  { value: 'other', en: 'Something else', te: 'ఇతర కారణం' },
] as const
export type ReportReason = (typeof REPORT_REASONS)[number]['value']

export const REPORT_DETAILS_MAX = 500

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type ReportInput = { type: ReportTarget; id: string; reason: ReportReason; details: string | null }

export function isReportTarget(v: unknown): v is ReportTarget {
  return typeof v === 'string' && (REPORT_TARGETS as readonly string[]).includes(v)
}

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v)
}

/** The body of POST /api/reports, checked. null = not a valid report. */
export function parseReport(body: unknown): ReportInput | null {
  const b = (body ?? {}) as Record<string, unknown>
  if (!isReportTarget(b.type) || !isUuid(b.id)) return null
  const reason = REPORT_REASONS.find((r) => r.value === b.reason)?.value
  if (!reason) return null
  const details = typeof b.details === 'string' ? b.details.trim().slice(0, REPORT_DETAILS_MAX) : ''
  return { type: b.type, id: b.id, reason, details: details || null }
}

export type ReportRow = {
  target_type: ReportTarget
  target_id: string
  reason: ReportReason
  details: string | null
  status: 'pending' | 'hidden' | 'kept'
  created_at: string
  handled_at: string | null
}

export type ReportGroup = {
  type: ReportTarget
  id: string
  status: ReportRow['status']
  count: number
  reports: Array<{ reason: ReportReason; details: string | null; created_at: string }>
  last: string
}

/** Ten people reporting one product is one thing to look at, not ten. Open and
 *  finished reports of the same thing stay apart: a new report after a decision
 *  is new work. Newest first. */
export function groupReports(rows: ReportRow[]): ReportGroup[] {
  const groups = new Map<string, ReportGroup>()
  for (const r of rows) {
    const key = `${r.status === 'pending' ? 'open' : 'done'}:${r.target_type}:${r.target_id}`
    const at = r.status === 'pending' ? r.created_at : r.handled_at ?? r.created_at
    const g = groups.get(key) ?? { type: r.target_type, id: r.target_id, status: r.status, count: 0, reports: [], last: at }
    g.count += 1
    g.reports.push({ reason: r.reason, details: r.details, created_at: r.created_at })
    if (at > g.last) { g.last = at; g.status = r.status }
    groups.set(key, g)
  }
  return [...groups.values()].sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0))
}
