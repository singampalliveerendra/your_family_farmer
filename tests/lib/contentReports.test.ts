import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { groupReports, parseReport, REPORT_REASONS, REPORT_TARGETS, type ReportRow } from '@/lib/contentReports'
import { isTakenDown } from '@/lib/produceStatus'

const ID = 'a0000000-0000-4000-8000-000000000001'
const src = (p: string) => readFileSync(p, 'utf8')

describe('parseReport', () => {
  it('takes a good report and trims the words', () => {
    expect(parseReport({ type: 'product', id: ID, reason: 'fake', details: '  not real  ' }))
      .toEqual({ type: 'product', id: ID, reason: 'fake', details: 'not real' })
  })
  it('empty words become null, long ones are cut', () => {
    expect(parseReport({ type: 'seller', id: ID, reason: 'other', details: '  ' })?.details).toBeNull()
    expect(parseReport({ type: 'seller', id: ID, reason: 'other', details: 'x'.repeat(900) })?.details).toHaveLength(500)
  })
  it.each([
    null, {}, { type: 'order', id: ID, reason: 'fake' }, { type: 'product', id: 'x', reason: 'fake' },
    { type: 'product', id: ID }, { type: 'product', id: ID, reason: 'constructor' },
  ])('refuses %j', (body) => expect(parseReport(body)).toBeNull())
})

describe('groupReports', () => {
  const row = (o: Partial<ReportRow>): ReportRow => ({
    target_type: 'product', target_id: 'p1', reason: 'fake', details: null, status: 'pending', created_at: '2026-12-01T00:00:00Z', handled_at: null, ...o,
  })
  it('many reports of one thing are one entry, newest first', () => {
    const g = groupReports([row({}), row({ created_at: '2026-12-03T00:00:00Z' }), row({ target_id: 'p2', created_at: '2026-12-02T00:00:00Z' })])
    expect(g.map((x) => [x.id, x.count])).toEqual([['p1', 2], ['p2', 1]])
  })
  it('a new report after a decision is open work again', () => {
    const g = groupReports([row({ status: 'kept', handled_at: '2026-12-02T00:00:00Z' }), row({ created_at: '2026-12-05T00:00:00Z' })])
    expect(g.map((x) => x.status)).toEqual(['pending', 'kept'])
  })
  it('the latest decision is the one shown', () => {
    const g = groupReports([
      row({ status: 'kept', handled_at: '2026-12-02T00:00:00Z' }), row({ status: 'hidden', handled_at: '2026-12-09T00:00:00Z' }),
    ])
    expect(g).toHaveLength(1)
    expect(g[0].status).toBe('hidden')
  })
})

describe('the SQL knows every kind and reason the app sends', () => {
  it.each(['scripts/content-reports-migration.sql', 'scripts/staging-schema.sql'])('%s', (file) => {
    const sql = src(file)
    const table = sql.slice(sql.indexOf('CREATE TABLE IF NOT EXISTS public.content_reports'))
    const list = (col: string) => [...table.match(new RegExp(`${col}[^\\n]*IN \\(([^)]*)\\)`))![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
    expect(list('target_type')).toEqual([...REPORT_TARGETS])
    expect(list('reason')).toEqual(REPORT_REASONS.map((r) => r.value))
    expect(sql).toContain('REVOKE ALL ON public.content_reports FROM anon, authenticated')
    expect(sql).toContain('ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY')
  })
})

describe('Google Play: terms and Report are where people need them', () => {
  it.each([
    ['src/components/consumer/ProductDetail.tsx', '<ReportLink type="product"'],
    ['src/app/aggregator/market/[id]/page.tsx', '<ReportLink type="product"'],
    ['src/components/farmer/TabSection.tsx', '<ReportLink type="seller"'],
    ['src/components/farmer/tabs/ReviewsTab.tsx', "review.from_order ? 'product_review' : 'farm_review'"],
    ['src/components/consumer/ProduceReviewsModal.tsx', '<ReportLink type="product_review"'],
    ['src/app/farmer/[slug]/page.tsx', 'from_order: true'],
    ['src/components/consumer/AuthModal.tsx', "mode === 'register' && <SignupTerms"],
    ['src/components/signup/SellerSignup.tsx', '<SignupTerms'],
    ['src/components/signup/AggregatorAgreement.tsx', '<AgreeText'],
    ['src/components/signup/SellerSignup.tsx', '<AggregatorAgreement'],
    ['src/components/consumer/ProduceReviewBox.tsx', '{terms.tick'],
    ['src/components/consumer/OrderFeedbackModal.tsx', 'terms.tick}'],
    ['src/components/farmer/tabs/ReviewsTab.tsx', '{terms.tick}'],
    ['src/components/farmer/tabs/ProduceTab.tsx', '<SellerTermsGate'],
    ['src/app/farmer/dashboard/page.tsx', '<SellerTermsGate sellerId={props.farmerId} skip={!!props.editData}'],
    ['src/app/farmer/dashboard/page.tsx', 'href="/terms"'],
    ['src/app/consumer/settings/page.tsx', 'href="/terms"'],
    ['src/app/rider/dashboard/page.tsx', 'href="/terms"'],
    ['src/components/home/HomeLanding.tsx', 'href="/terms"'],
    ['src/app/moderator/ModeratorShell.tsx', '/moderator/content-reports'],
  ])('%s has %s', (file, text) => expect(src(file)).toContain(text))

  it('the terms promise the Report button, and the policy says what a report keeps', () => {
    expect(src('src/app/terms/TermsContent.tsx')).toContain('Press “Report”')
    expect(src('src/app/privacy/PrivacyContent.tsx')).toContain('We do not save who sent it.')
  })
})

describe('a product a moderator hid', () => {
  it('is gone from its own page and from the link preview too, not only the shop', () => {
    for (const status of ['suspended', 'rejected', 'pending_review']) expect(isTakenDown({ status }), status).toBe(true)
    for (const status of ['available', 'sold_out', 'coming_soon', 'paused', null]) expect(isTakenDown({ status }), String(status)).toBe(false)
    for (const f of ['page', 'layout']) expect(src(`src/app/consumer/produce/[id]/${f}.tsx`), f).toMatch(/\|\| isTakenDown\(/)
  })
})
