'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { listPriceLabel } from '@/lib/packPricing'
import { useRouter } from 'next/navigation'
import ModeratorShell, { useModeratorAuth } from '../ModeratorShell'
import { harvestClock, freshnessLabel } from '@/lib/harvest'

type Listing = {
  id: string
  farmer_id: string
  farmer_name: string
  /** The seller is an aggregator without a Selling plan (sellerVisibility.ts). */
  hidden_from_buyers?: boolean
  name: string
  variety: string | null
  method: string | null
  unit: string | null
  stock_qty: number | null
  brix: number | null
  price_tier_1_price: number | null
  /** Sold in packs: one pack's size (in the unit) and price. */
  retail_pack_size?: number | string | null
  retail_pack_price?: number | string | null
  status: string
  rejection_reason: string | null
  created_at: string
  harvest_date: string | null
  shelf_life_days: number | null
  rating_avg: number | null
  review_count: number | null
  purchase_count: number | null
}

type Tab = 'pending' | 'active' | 'rejected'

const TABS: { key: Tab; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'active', label: 'Active listings' },
  { key: 'rejected', label: 'Rejected / Suspended' },
]

const METHOD_LABEL: Record<string, string> = {
  natural: 'Natural', organic: 'Organic', low_chemical: 'Semi Organic', chemical: 'Chemical',
}

function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

export default function ModeratorListingsPage() {
  const router = useRouter()
  const { zone, checked } = useModeratorAuth()
  const [tab, setTab] = useState<Tab>('pending')
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<Listing | null>(null)
  const [reason, setReason] = useState('')
  // Sort + filter controls for the harvest list.
  const [sortBy, setSortBy] = useState<'fresh' | 'rating' | 'purchases'>('fresh')
  const [methodFilter, setMethodFilter] = useState('all')
  const [farmerFilter, setFarmerFilter] = useState('all')

  const load = useCallback(async (t: Tab) => {
    setLoading(true)
    setError('')
    const r = await fetch(`/api/moderator/listings?tab=${t}`, { credentials: 'same-origin' }).catch(() => null)
    setLoading(false)
    if (!r) { setError('Network error.'); return }
    const json = await r.json().catch(() => ({}))
    if (!r.ok) { setError(json?.error ?? 'Could not load listings.'); return }
    setListings((json.listings ?? []) as Listing[])
  }, [])

  useEffect(() => { if (checked) void load(tab) }, [checked, tab, load])

  // Farmers present in the loaded list → the "Filter by farmer" options.
  const farmerOptions = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of listings) if (l.farmer_id) m.set(l.farmer_id, l.farmer_name)
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [listings])

  // Apply method + farmer filters, then sort by harvest date / rating / purchases.
  const visibleListings = useMemo(() => {
    let arr = listings
    if (methodFilter !== 'all') arr = arr.filter((l) => (l.method ?? '') === methodFilter)
    if (farmerFilter !== 'all') arr = arr.filter((l) => l.farmer_id === farmerFilter)
    const ts = (iso: string | null) => {
      const t = iso ? new Date(iso).getTime() : NaN
      return Number.isNaN(t) ? -Infinity : t
    }
    return [...arr].sort((a, b) => {
      if (sortBy === 'rating') {
        return (b.rating_avg ?? 0) - (a.rating_avg ?? 0) || (b.review_count ?? 0) - (a.review_count ?? 0)
      }
      if (sortBy === 'purchases') {
        return (b.purchase_count ?? 0) - (a.purchase_count ?? 0)
      }
      return ts(b.harvest_date) - ts(a.harvest_date)
    })
  }, [listings, methodFilter, farmerFilter, sortBy])

  const act = async (l: Listing, action: 'approve' | 'reject' | 'suspend', rejectReason?: string) => {
    if (busyId) return
    setBusyId(l.id)
    const r = await fetch(`/api/moderator/listings/${l.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ action, reason: rejectReason }),
    }).catch(() => null)
    setBusyId(null)
    if (!r || !r.ok) {
      const json = r ? await r.json().catch(() => ({})) : {}
      setError(json?.error ?? 'Action failed.')
      return
    }
    // Remove from the current tab — it moved to another status.
    setListings((list) => list.filter((x) => x.id !== l.id))
    setRejecting(null)
    setReason('')
  }

  if (!checked || !zone) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-green-700 border-t-transparent rounded-full animate-spin" />
      </main>
    )
  }

  return (
    <ModeratorShell title="Listing management" subtitle="Review, approve or reject farmer harvest listings" zone={zone}>
      <div className="flex justify-end mb-3">
        <button
          onClick={() => router.push('/moderator/listings/new')}
          className="bg-green-800 text-white text-sm font-bold px-4 py-2 rounded-xl active:bg-green-900"
        >
          + Add harvest
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 mb-4">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 transition-colors ${
              tab === t.key ? 'border-green-700 text-green-800' : 'border-transparent text-gray-400 hover:text-gray-600'
            }`}
          >
            {t.label}
            {t.key === 'pending' && listings.length > 0 && tab === 'pending' && (
              <span className="ml-1.5 text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">{listings.length}</span>
            )}
          </button>
        ))}
      </div>

      {/* Sort + filter controls for the harvest list. */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'fresh' | 'rating' | 'purchases')}
          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:border-green-500 focus:outline-none"
        >
          <option value="fresh">⏱ Harvest date (newest)</option>
          <option value="rating">⭐ Rating</option>
          <option value="purchases">🔥 Purchases</option>
        </select>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:border-green-500 focus:outline-none"
        >
          <option value="all">All methods</option>
          <option value="natural">Natural</option>
          <option value="organic">Organic</option>
          <option value="low_chemical">Semi Organic</option>
          <option value="chemical">Chemical</option>
        </select>
        <select
          value={farmerFilter}
          onChange={(e) => setFarmerFilter(e.target.value)}
          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:border-green-500 focus:outline-none"
        >
          <option value="all">All farmers</option>
          {farmerOptions.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-2 text-sm font-semibold mb-4">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-gray-400 py-10 text-center">Loading…</p>
      ) : visibleListings.length === 0 ? (
        <div className="text-center py-14 bg-white rounded-2xl border border-gray-100">
          <div className="text-5xl mb-3">🧺</div>
          <p className="font-semibold text-gray-500 text-sm">
            {tab === 'pending' ? 'No listings waiting for review' : tab === 'active' ? 'No active listings' : 'No rejected or suspended listings'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleListings.map((l) => (
            <div key={l.id} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-gray-900">
                    {l.name}{l.variety ? ` — ${l.variety}` : ''}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {l.farmer_name} · Submitted {timeAgo(l.created_at)}
                  </p>
                  {l.hidden_from_buyers && (
                    <p className="mt-1 inline-block rounded-full bg-[#f8e1d6] px-2 py-0.5 text-[10px] font-bold text-[#7a2a0c]">
                      🚫 Hidden from buyers – no Selling plan
                    </p>
                  )}
                </div>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${
                  l.status === 'pending_review' ? 'bg-amber-100 text-amber-700'
                  : l.status === 'available' ? 'bg-green-100 text-green-700'
                  : l.status === 'rejected' ? 'bg-red-100 text-red-600'
                  : l.status === 'suspended' ? 'bg-orange-100 text-orange-700'
                  : 'bg-gray-100 text-gray-500'
                }`}>
                  {l.status === 'pending_review' ? 'Pending review' : l.status === 'available' ? 'Active' : l.status === 'rejected' ? 'Rejected' : l.status === 'suspended' ? 'Suspended' : l.status}
                </span>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-gray-600">
                {listPriceLabel(l) && <span>Price: <b>{listPriceLabel(l)!.price}{listPriceLabel(l)!.per}</b></span>}
                {l.stock_qty != null && <span>Stock: <b>{l.stock_qty} {l.unit || 'kg'}</b></span>}
                {l.method && <span>Method: <b>{METHOD_LABEL[l.method] ?? l.method}</b></span>}
                {l.brix != null && <span>BRIX: <b>{l.brix}</b></span>}
                {l.rating_avg != null && (l.review_count ?? 0) > 0 && (
                  <span>Rating: <b>{l.rating_avg.toFixed(1)}★</b> ({l.review_count})</span>
                )}
                {(l.purchase_count ?? 0) > 0 && <span>Purchases: <b>{l.purchase_count}</b></span>}
              </div>

              {/* Harvest clock + freshness — same "Harvested 2h ago" the buyer
                  sees, so the moderator can judge freshness on the listing. */}
              {l.harvest_date && (
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-green-700 bg-green-50 rounded-full px-2 py-0.5">
                    ⏱ {harvestClock(l.harvest_date)}
                  </span>
                  {l.shelf_life_days != null && (
                    <span className="text-[11px] text-gray-500">Shelf life: <b>{l.shelf_life_days}d</b></span>
                  )}
                  {(() => {
                    const fresh = freshnessLabel(l.harvest_date, l.shelf_life_days)
                    return fresh ? <span className="text-[11px] font-semibold text-amber-700">{fresh}</span> : null
                  })()}
                </div>
              )}

              {l.status === 'rejected' && l.rejection_reason && (
                <p className="mt-2 text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">Reason: {l.rejection_reason}</p>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2 mt-3">
                <button
                  onClick={() => router.push(`/moderator/listings/${l.id}/edit`)}
                  disabled={busyId === l.id}
                  className="bg-white border border-gray-300 text-gray-700 text-xs font-bold px-3 py-1.5 rounded-lg active:bg-gray-50 disabled:opacity-50"
                >
                  ✎ Edit
                </button>
                {l.status === 'pending_review' && (
                  <>
                    <button
                      onClick={() => act(l, 'approve')}
                      disabled={busyId === l.id}
                      className="bg-green-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg active:bg-green-800 disabled:opacity-50"
                    >
                      ✓ Approve
                    </button>
                    <button
                      onClick={() => { setRejecting(l); setReason('') }}
                      disabled={busyId === l.id}
                      className="bg-white border border-red-200 text-red-600 text-xs font-bold px-3 py-1.5 rounded-lg active:bg-red-50 disabled:opacity-50"
                    >
                      ✕ Reject
                    </button>
                  </>
                )}
                {l.status === 'available' && (
                  <button
                    onClick={() => act(l, 'suspend')}
                    disabled={busyId === l.id}
                    className="bg-red-600 border border-red-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg active:bg-red-700 disabled:opacity-50"
                  >
                    Suspend
                  </button>
                )}
                {(l.status === 'rejected' || l.status === 'suspended') && (
                  <button
                    onClick={() => act(l, 'approve')}
                    disabled={busyId === l.id}
                    className="bg-green-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg active:bg-green-800 disabled:opacity-50"
                  >
                    {l.status === 'suspended' ? 'Re-activate' : 'Approve anyway'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reject modal */}
      {rejecting && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-end md:items-center justify-center p-4" onClick={() => setRejecting(null)}>
          <div className="bg-white rounded-2xl w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <p className="font-bold text-gray-900">Reject “{rejecting.name}”</p>
            <p className="text-xs text-gray-500 mt-1">The farmer will see this reason. Be specific so they can fix it.</p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              autoFocus
              placeholder="e.g. Price is far above the suggested range for tomatoes"
              className="w-full mt-3 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-green-500"
            />
            <div className="flex gap-2 mt-3 justify-end">
              <button onClick={() => setRejecting(null)} className="text-sm text-gray-500 px-3 py-2">Cancel</button>
              <button
                onClick={() => act(rejecting, 'reject', reason.trim())}
                disabled={!reason.trim() || busyId === rejecting.id}
                className="bg-red-600 text-white text-sm font-bold px-4 py-2 rounded-xl disabled:opacity-50"
              >
                Reject listing
              </button>
            </div>
          </div>
        </div>
      )}
    </ModeratorShell>
  )
}
