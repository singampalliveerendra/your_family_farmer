import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// "Your plan" and its receipt in the shop look (2026-12-25). Text and decoration
// may go; features, routes and the plain look on the other pages may not.
const src = (p: string) => readFileSync(p, 'utf8')
const page = src('src/app/aggregator/subscription/page.tsx')
const receipt = src('src/app/aggregator/subscription/receipt/[id]/page.tsx')

describe('your plan', () => {
  it.each([
    'fallback="/aggregator/dashboard"', '"/aggregator/market"', '"/aggregator/login?next=/aggregator/subscription"',
    '/aggregator/subscription/receipt/${phase.subscriptionId}', '/aggregator/subscription/receipt/${s.id}',
    "buy(ask.plan, 'after_current')", "buy(ask.plan, 'now')", 'Included free for you', 'No refunds or part payments',
    'Switched off', 'No plans are on offer right now', 'useBackToClose(!!ask',
  ])('%s', (s) => expect(page).toContain(s))
  it('no answer from the server is not "plans are not open yet"', () => {
    expect(page).toMatch(/if \(!j\) \{ setState\(\(s\) => \(s === 'ready' \? s : 'failed'\)\)/)
  })
  it('brings the payment message into view', () => {
    expect(page).toContain('messageRef.current?.scrollIntoView')
  })
})

describe('receipt', () => {
  it.each(['@page { size: A4; margin: 12mm; }', 'window.print()', 'id="yff-receipt"', 'Billed to', 'Total paid', 'This is not a GST invoice', 'href="/aggregator/subscription"'])(
    '%s', (s) => expect(receipt).toContain(s))
})

describe('plan card', () => {
  it('only the aggregator plan page asks for the shop look', () => {
    expect(page).toMatch(/<PlanCard[^>]*\bshop\b/)
    expect(src('src/components/home/AggregatorPlans.tsx')).not.toMatch(/\bshop\b/)
    expect(src('src/app/moderator/subscriptions/page.tsx')).not.toMatch(/<PlanCard[^>]*\bshop\b/)
  })
})
