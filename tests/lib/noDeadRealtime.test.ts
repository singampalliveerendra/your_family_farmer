import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { BUYER_ORDERS_POLL_MS, BUYER_ORDER_DETAIL_POLL_MS } from '@/lib/useOrderPolling'

// 2026-12-02: the app held three Supabase realtime channels (the home feed on
// produce_listings, the buyer's orders list and one order on `orders`). None
// ever fired: the realtime publication carries only `orders`, and `orders` has
// no policy the public key can SELECT through, so realtime delivers nothing.
// They only kept a websocket open on every buyer's phone. Screens that must
// stay current poll an authenticated route instead (src/lib/useOrderPolling.ts).
//
// If realtime is ever wanted again, it needs the table in the publication AND
// a readable policy for the subscriber. Do that first, then remove this guard.

const ROOT = join(__dirname, '../..')
const SRC = join(ROOT, 'src')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return files(p)
    return /\.(ts|tsx)$/.test(name) ? [p] : []
  })
}

function code(path: string): string {
  // Comments may still mention the old channels; only live code counts.
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

describe('no dead Supabase realtime channels', () => {
  it('no source file opens a realtime channel', () => {
    const offenders = files(SRC)
      .filter((p) => /\.channel\(|postgres_changes/.test(code(p)))
      .map((p) => relative(ROOT, p).split('\\').join('/'))
    expect(offenders).toEqual([])
  })

  it('the buyer order screens do not refetch on both focus and visibilitychange', () => {
    // The two events fire together when the buyer returns to the tab, so
    // listening to both sent every refetch twice.
    for (const rel of ['src/app/consumer/orders/page.tsx', 'src/app/consumer/orders/[id]/page.tsx']) {
      const src = code(join(ROOT, rel))
      expect(src, rel).not.toMatch(/addEventListener\(\s*'focus'/)
      expect(src, rel).toMatch(/useOrderPolling\(/)
    }
  })

  it('buyer poll intervals stay gentle', () => {
    expect(BUYER_ORDERS_POLL_MS).toBeGreaterThanOrEqual(25_000)
    expect(BUYER_ORDER_DETAIL_POLL_MS).toBeGreaterThanOrEqual(10_000)
  })
})
