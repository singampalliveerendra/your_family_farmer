'use client'

import { useCallback, useEffect, useState } from 'react'
import ModeratorShell, { useModeratorAuth } from '../ModeratorShell'

/* "Delete my account" requests (2026-12-22, Google Play). Farmers, aggregators
 * and riders ask from the app; anyone can ask from /delete-account. The
 * moderator calls the phone to confirm, closes open orders, then presses
 * Delete. Buyers who are logged in delete themselves and never appear here. */

type Req = {
  id: string
  role: 'buyer' | 'farmer' | 'aggregator' | 'rider'
  phone: string
  name: string | null
  reason: string | null
  source: 'app' | 'web'
  status: 'pending' | 'done' | 'rejected'
  note: string | null
  created_at: string
  handled_at: string | null
  account_found: boolean | null
  open_count: number | null
}

const ROLE_LABEL: Record<Req['role'], string> = { buyer: 'Buyer', farmer: 'Farmer', aggregator: 'Aggregator', rider: 'Delivery rider' }

type Loaded = { list: Req[] } | { error: string }

async function fetchRequests(): Promise<Loaded> {
  const r = await fetch('/api/moderator/deletions', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null)
  if (!r) return { error: 'Network error.' }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) return { error: (j as { error?: string })?.error ?? 'Could not load requests.' }
  return { list: ((j as { requests?: Req[] }).requests ?? []) }
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '')

export default function ModeratorDeletionsPage() {
  const { zone, checked } = useModeratorAuth()
  const [list, setList] = useState<Req[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rowError, setRowError] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})

  const apply = useCallback((res: Loaded) => {
    setLoading(false)
    if ('error' in res) { setError(res.error); return }
    setError('')
    setList(res.list)
  }, [])
  // A reload after an action keeps the list on screen while it refreshes.
  const load = useCallback(async () => { apply(await fetchRequests()) }, [apply])

  useEffect(() => {
    if (!checked) return
    let live = true
    void fetchRequests().then((res) => { if (live) apply(res) })
    return () => { live = false }
  }, [checked, apply])

  const act = async (req: Req, action: 'complete' | 'reject') => {
    if (action === 'complete') {
      const ok = window.confirm(
        `Delete the ${ROLE_LABEL[req.role].toLowerCase()} account of ${req.name ?? 'this person'} (+91 ${req.phone})?\n\n` +
        'Their name, phone, address, photos and login are removed for good. Past orders stay without their details. This cannot be undone.',
      )
      if (!ok) return
    }
    setBusyId(req.id)
    setRowError((m) => ({ ...m, [req.id]: '' }))
    const r = await fetch(`/api/moderator/deletions/${req.id}`, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, note: notes[req.id] ?? '' }),
    }).catch(() => null)
    setBusyId(null)
    const j = r ? await r.json().catch(() => ({})) : {}
    if (!r?.ok) { setRowError((m) => ({ ...m, [req.id]: (j as { error?: string }).error ?? 'Network error.' })); return }
    void load()
  }

  if (!checked || !zone) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-green-700 border-t-transparent rounded-full animate-spin" />
      </main>
    )
  }

  const pending = list.filter((r) => r.status === 'pending')
  const closed = list.filter((r) => r.status !== 'pending')

  return (
    <ModeratorShell title="Account deletions" zone={zone}>
      <div className="p-4 space-y-4">
        <p className="text-sm text-gray-600">
          People who asked to delete their account. <b>Call the phone first</b> to check it is really
          them (a web request can be typed by anyone). Orders still in progress must be completed,
          declined or cancelled before you can delete. Finish each request within 7 days — the
          privacy policy promises it.
        </p>

        {error && <p className="text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
        {loading && list.length === 0 && <p className="text-sm text-gray-500">Loading…</p>}
        {!loading && !error && pending.length === 0 && (
          <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-100 px-4 py-6 text-center">No open requests.</p>
        )}

        {pending.map((r) => (
          <div key={r.id} className="bg-white rounded-2xl border border-amber-200 p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-extrabold text-gray-900">{r.name || 'No name given'}</p>
                <p className="text-sm text-gray-700">
                  {ROLE_LABEL[r.role]} · <a href={`tel:+91${r.phone}`} className="text-green-700 font-bold underline">+91 {r.phone}</a>
                </p>
              </div>
              <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-gray-100 text-gray-700 whitespace-nowrap">
                {r.source === 'app' ? 'From the app' : 'Web form'}
              </span>
            </div>
            <p className="text-xs text-gray-500">Asked {when(r.created_at)}</p>
            {r.reason && <p className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2">“{r.reason}”</p>}
            <p className="text-sm">
              {r.account_found === false && <span className="text-gray-600">No account with this phone — pressing Delete just closes the request.</span>}
              {r.account_found && (r.open_count ?? 0) > 0 && (
                <span className="text-red-700 font-semibold">{r.open_count} order{r.open_count === 1 ? '' : 's'} still in progress — close them first.</span>
              )}
              {r.account_found && r.open_count === 0 && <span className="text-green-700 font-semibold">Nothing in progress — ready to delete.</span>}
            </p>
            <input
              value={notes[r.id] ?? ''} onChange={(e) => setNotes((m) => ({ ...m, [r.id]: e.target.value }))}
              placeholder="Note (needed to reject, e.g. 'owner says they did not ask')"
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm"
            />
            {rowError[r.id] && <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">{rowError[r.id]}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => void act(r, 'complete')} disabled={busyId === r.id}
                className="flex-1 bg-red-600 disabled:bg-red-300 text-white font-bold py-2.5 rounded-xl text-sm"
              >
                {busyId === r.id ? 'Working…' : 'Delete account'}
              </button>
              <button
                onClick={() => void act(r, 'reject')} disabled={busyId === r.id}
                className="flex-1 bg-white border border-gray-300 text-gray-800 font-bold py-2.5 rounded-xl text-sm"
              >
                Reject
              </button>
            </div>
          </div>
        ))}

        {closed.length > 0 && (
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide px-1 mb-1.5">Finished</p>
            <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100">
              {closed.map((r) => (
                <div key={r.id} className="px-4 py-3 text-sm">
                  <span className={`font-bold ${r.status === 'done' ? 'text-gray-900' : 'text-amber-800'}`}>
                    {r.status === 'done' ? 'Deleted' : 'Rejected'}
                  </span>{' '}
                  · {ROLE_LABEL[r.role]} · {r.phone} · {when(r.handled_at)}
                  {r.note && <span className="block text-xs text-gray-500 mt-0.5">{r.note}</span>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModeratorShell>
  )
}
