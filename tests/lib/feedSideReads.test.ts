import { describe, it, expect } from 'vitest'
import { feedSideReads } from '@/lib/feedSideReads'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

const PRODUCE = [
  { id: 'l1', farmer_id: 'f1' },
  { id: 'l2', farmer_id: 'f1' },
  { id: 'l3', farmer_id: 'f2' },
]

describe('feedSideReads', () => {
  it('starts all three reads together, before any of them answers', async () => {
    const started: string[] = []
    const s = deferred<string>(), a = deferred<string>(), c = deferred<string>()
    const run = feedSideReads(PRODUCE, {
      sellers: (ids) => { started.push(`sellers:${ids.join(',')}`); return s.promise },
      areas: (ids) => { started.push(`areas:${ids.join(',')}`); return a.promise },
      counts: (ids) => { started.push(`counts:${ids.join(',')}`); return c.promise },
    })
    // Nothing has answered yet, and all three are already in flight.
    expect(started).toEqual(['sellers:f1,f2', 'areas:f1,f2', 'counts:l1,l2,l3'])
    c.resolve('C'); a.resolve('A'); s.resolve('S')
    expect(await run).toEqual({ sellers: 'S', areas: 'A', counts: 'C' })
  })

  it('farmer ids are de-duplicated; blanks are dropped', async () => {
    let seen: string[] = []
    await feedSideReads([...PRODUCE, { id: '', farmer_id: '' }], {
      sellers: async (ids) => { seen = ids },
      areas: async () => ({}),
      counts: async (ids) => ids,
    }).then((r) => expect(r.counts).toEqual(['l1', 'l2', 'l3']))
    expect(seen).toEqual(['f1', 'f2'])
  })
})
