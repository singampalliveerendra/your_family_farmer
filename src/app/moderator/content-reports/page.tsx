'use client'

import { useCallback, useEffect, useState } from 'react'
import ModeratorShell, { useModeratorAuth } from '../ModeratorShell'
import { REPORT_REASONS, type ReportGroup, type ReportReason, type ReportTarget } from '@/lib/contentReports'
import type { TargetInfo } from '@/lib/contentReportsServer'

/* Products, sellers and reviews that people reported (2026-12-31, Google Play).
 * Nothing is hidden until a moderator presses Hide here. */

type Item = ReportGroup & { target: TargetInfo | null }
type Loaded = { list: Item[] } | { error: string }
type Action = 'hide' | 'keep' | 'show'

const KIND: Record<ReportTarget, string> = { product: 'Product', seller: 'Seller', farm_review: 'Review of a farm', product_review: 'Review of a product' }
const reasonLabel = (r: ReportReason) => REPORT_REASONS.find((x) => x.value === r)?.en ?? r
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
const keyOf = (i: Item) => `${i.status === 'pending' ? 'open' : 'done'}:${i.type}:${i.id}`

async function fetchReports(): Promise<Loaded> {
  const r = await fetch('/api/moderator/content-reports', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null)
  if (!r) return { error: 'Network error.' }
  const j = (await r.json().catch(() => ({}))) as { items?: Item[]; error?: string }
  return r.ok ? { list: j.items ?? [] } : { error: j.error ?? 'Could not load the reports.' }
}

export default function ModeratorContentReportsPage() {
  const { zone, checked } = useModeratorAuth()
  const [list, setList] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [rowError, setRowError] = useState<Record<string, string>>({})

  const apply = useCallback((res: Loaded) => {
    setLoading(false)
    if ('error' in res) { setError(res.error); return }
    setError('')
    setList(res.list)
  }, [])

  useEffect(() => {
    if (!checked) return
    let live = true
    void fetchReports().then((res) => { if (live) apply(res) })
    return () => { live = false }
  }, [checked, apply])

  const act = async (item: Item, action: Action) => {
    const what = item.type === 'product' ? 'product' : 'review'
    if (action === 'hide' && !window.confirm(`Hide this ${what} from buyers?`)) return
    const key = keyOf(item)
    setBusy(key)
    setRowError((m) => ({ ...m, [key]: '' }))
    const r = await fetch('/api/moderator/content-reports', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: item.type, id: item.id, action }),
    }).catch(() => null)
    const j = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {}
    if (!r?.ok) { setBusy(null); setRowError((m) => ({ ...m, [key]: j.error ?? 'Network error.' })); return }
    apply(await fetchReports())
    setBusy(null)
  }

  if (!checked || !zone) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-green-700 border-t-transparent rounded-full animate-spin" />
      </main>
    )
  }

  const open = list.filter((i) => i.status === 'pending')
  const done = list.filter((i) => i.status !== 'pending')

  return (
    <ModeratorShell title="Reported content" zone={zone}>
      <div className="p-4 space-y-4 max-w-3xl">
        <p className="text-sm text-gray-600">
          Products, sellers and reviews that people reported. Buyers still see them until you press Hide.
        </p>

        {error && <p className="text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
        {loading && list.length === 0 && <p className="text-sm text-gray-500">Loading…</p>}
        {!loading && !error && open.length === 0 && (
          <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-100 px-4 py-6 text-center">No open reports.</p>
        )}

        {open.map((i) => {
          const key = keyOf(i)
          return (
            <div key={key} className="bg-white rounded-2xl border border-amber-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <About item={i} />
                <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-amber-100 text-amber-900 whitespace-nowrap">
                  {i.count} report{i.count === 1 ? '' : 's'}
                </span>
              </div>
              <ul className="space-y-1.5 border-t border-gray-100 pt-3">
                {i.reports.map((r, n) => (
                  <li key={n} className="text-sm text-gray-700">
                    <b>{reasonLabel(r.reason)}</b> <span className="text-xs text-gray-500">· {when(r.created_at)}</span>
                    {r.details && <span className="block text-gray-600 break-words">“{r.details}”</span>}
                  </li>
                ))}
              </ul>
              {i.type === 'seller' && (
                <p className="text-xs text-gray-600">Call the seller to sort it out. To take a product down, use the Listings page.</p>
              )}
              {rowError[key] && <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">{rowError[key]}</p>}
              <div className="flex gap-2">
                {i.type !== 'seller' && i.target?.visible && (
                  <button onClick={() => void act(i, 'hide')} disabled={busy === key} className="flex-1 bg-red-600 disabled:bg-red-300 text-white font-bold py-2.5 rounded-xl text-sm">
                    {busy === key ? 'Working…' : i.type === 'product' ? 'Hide product' : 'Hide review'}
                  </button>
                )}
                <button onClick={() => void act(i, 'keep')} disabled={busy === key} className="flex-1 bg-white border border-gray-300 text-gray-800 font-bold py-2.5 rounded-xl text-sm disabled:opacity-50">
                  {i.type === 'seller' || !i.target?.visible ? 'Close report' : 'Nothing wrong'}
                </button>
              </div>
            </div>
          )
        })}

        {done.length > 0 && (
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide px-1 mb-1.5">Finished</p>
            <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100">
              {done.map((i) => {
                const key = keyOf(i)
                const hiddenReview = i.type !== 'product' && i.type !== 'seller' && i.status === 'hidden' && i.target?.visible === false
                return (
                  <div key={key} className="px-4 py-3 space-y-1.5">
                    <About item={i} />
                    <p className="text-xs text-gray-500">
                      <b className={i.status === 'hidden' ? 'text-red-700' : 'text-gray-700'}>{i.status === 'hidden' ? 'Hidden' : 'Closed'}</b> · {when(i.last)}
                      {i.type === 'product' && i.status === 'hidden' && i.target?.visible === false && ' · put it back from the Listings page'}
                    </p>
                    {rowError[key] && <p className="text-sm text-red-700">{rowError[key]}</p>}
                    {hiddenReview && (
                      <button onClick={() => void act(i, 'show')} disabled={busy === key} className="text-sm font-bold text-green-700 underline py-1.5 disabled:opacity-50">Show this review again</button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </ModeratorShell>
  )
}

function About({ item }: { item: Item }) {
  const t = item.target
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-gray-500">{KIND[item.type]}{t && t.visible === false ? ' · not shown to buyers now' : ''}</p>
      {!t ? <p className="font-extrabold text-gray-900">No longer in the app</p> : (
        <>
          <p className="font-extrabold text-gray-900 break-words">
            {t.title || 'No name'}{t.stars != null && <span className="font-bold text-amber-700"> · {t.stars} ★</span>}
          </p>
          {t.text && <p className="text-sm text-gray-700 break-words line-clamp-4">{t.text}</p>}
          <p className="text-sm text-gray-600">
            {item.type !== 'seller' && t.seller && <>Seller: {t.seller} · </>}
            {t.href && <a href={t.href} target="_blank" rel="noopener noreferrer" className="font-bold text-green-700 underline">Open page</a>}
          </p>
        </>
      )}
    </div>
  )
}
