'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'

type Rider = { id: string; name: string | null; phone: string; status: string; vehicle_type: string | null; vehicle_number: string | null }

// One line inside a delivery job. A job is every home-delivery line from one
// farmer in one checkout — one pickup, one drop — so the card lists its items
// instead of pretending each line is its own trip. `id` on the job is the
// anchor order the action endpoints are posted to; they expand it to the rest
// of the job server-side.
type JobItem = {
  id: string
  produce_name: string | null
  quantity: number | null
  unit: string | null
  total_price: number | null
}

type AvailableOrder = {
  id: string
  itemCount: number
  items: JobItem[]
  total_price: number | null
  payment_method: string | null
  payment_status: string | null
  delivery_pincode: string | null
  delivery_fee: number | null
  created_at: string
  farmer: { name: string; village: string; farm_address: string | null } | null
}

type DeliveryStatus = 'assigned' | 'picked_up' | 'out_for_delivery'

type MyOrder = {
  id: string
  itemCount: number
  items: JobItem[]
  total_price: number | null
  buyer_name: string | null
  buyer_phone: string | null
  payment_method: string | null
  payment_status: string | null
  // Part-paid COD: rupees to collect in cash at the door. 0/null when the
  // buyer already paid in full online.
  cod_balance_due: number | null
  delivery_status: DeliveryStatus
  delivery_address: string | null
  delivery_city: string | null
  delivery_landmark: string | null
  delivery_pincode: string | null
  delivery_alt_phone: string | null
  delivery_fee: number | null
  assigned_at: string | null
  picked_up_at: string | null
  out_for_delivery_at: string | null
  farmer: { id: string; name: string; village: string; phone: string | null; farm_address: string | null } | null
}

type HistoryOrder = {
  id: string
  itemCount: number
  items: JobItem[]
  total_price: number | null
  buyer_name: string | null
  payment_method: string | null
  delivery_pincode: string | null
  delivery_fee: number | null
  delivered_at: string | null
  created_at: string
  farmer: { name: string; village: string } | null
}

export default function RiderDashboardPage() {
  const { L, lang } = useLang()
  const router = useRouter()
  const [rider, setRider] = useState<Rider | null>(null)
  const [available, setAvailable] = useState<AvailableOrder[]>([])
  const [mine, setMine] = useState<MyOrder[]>([])
  const [history, setHistory] = useState<HistoryOrder[]>([])
  const [tab, setTab] = useState<'available' | 'mine' | 'history'>('available')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({})
  const [otpError, setOtpError] = useState<Record<string, string>>({})

  // Pull current rider once. If the cookie is invalid or the account isn't
  // active, /api/rider/me returns rider:null and we kick back to login.
  useEffect(() => {
    let cancelled = false
    fetch('/api/rider/me', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return
        if (!json?.rider) { router.replace('/rider/login'); return }
        setRider(json.rider as Rider)
      })
      .catch(() => { if (!cancelled) router.replace('/rider/login') })
    return () => { cancelled = true }
  }, [router])

  const refresh = useCallback(async () => {
    setError('')
    const r = await fetch('/api/rider/orders', { credentials: 'same-origin' }).catch(() => null)
    if (!r) { setError(L('Network error.', 'నెట్‌వర్క్ లోపం')); setLoading(false); return }
    const json = await r.json().catch(() => ({}))
    if (!r.ok) { setError(json?.error ?? L('Could not load orders.', 'ఆర్డర్‌లు లోడ్ చేయలేకపోయాము')); setLoading(false); return }
    setAvailable((json.available ?? []) as AvailableOrder[])
    setMine((json.mine ?? []) as MyOrder[])
    setHistory((json.history ?? []) as HistoryOrder[])
    setLoading(false)
  }, [])

  // Refresh on mount and every 15 seconds so a rider sees new orders without
  // having to manually pull. Cheap query — small mandal scale.
  useEffect(() => {
    if (!rider) return
    void refresh()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 15_000)
    return () => clearInterval(t)
  }, [rider, refresh])

  const handleLogout = async () => {
    await fetch('/api/rider/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => null)
    router.replace('/rider/login')
  }

  const callOrderAction = useCallback(async (
    orderId: string,
    endpoint: 'accept' | 'pickup' | 'out-for-delivery' | 'deliver',
    payload?: Record<string, unknown>,
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    const r = await fetch(`/api/rider/orders/${orderId}/${endpoint}`, {
      method: 'POST',
      headers: payload ? { 'Content-Type': 'application/json' } : undefined,
      credentials: 'same-origin',
      body: payload ? JSON.stringify(payload) : undefined,
    }).catch(() => null)
    if (!r) return { ok: false, error: 'Network error.' }
    const json = await r.json().catch(() => ({}))
    if (!r.ok || !json?.ok) return { ok: false, error: json?.error ?? 'Action failed.' }
    return { ok: true }
  }, [])

  const handleAccept = async (id: string) => {
    if (busyId) return
    setBusyId(id)
    const res = await callOrderAction(id, 'accept')
    setBusyId(null)
    if (!res.ok) { setError(res.error); return }
    setTab('mine')
    await refresh()
  }

  const handlePickup = async (id: string) => {
    if (busyId) return
    setBusyId(id)
    const res = await callOrderAction(id, 'pickup')
    setBusyId(null)
    if (!res.ok) { setError(res.error); return }
    await refresh()
  }

  const handleOutForDelivery = async (id: string) => {
    if (busyId) return
    setBusyId(id)
    const res = await callOrderAction(id, 'out-for-delivery')
    setBusyId(null)
    if (!res.ok) { setError(res.error); return }
    await refresh()
  }

  const handleDeliver = async (id: string) => {
    if (busyId) return
    const otp = (otpInputs[id] ?? '').trim()
    if (!/^\d{4}$/.test(otp)) {
      setOtpError((m) => ({ ...m, [id]: L('Enter the 4-digit code from the customer.', 'కస్టమర్ నుండి 4-అంకెల కోడ్ నమోదు చేయండి') }))
      return
    }

    // Part-paid COD: the buyer prepaid a deposit and owes the rest in cash. The
    // handover code only proves we reached the right customer — it says nothing
    // about the money — so the rider confirms the cash separately, and the
    // server refuses to close the order without it.
    const order = mine.find((o) => o.id === id)
    const due = Number(order?.cod_balance_due) || 0
    if (due > 0) {
      const ok = confirm(L(
        `Collect ₹${due} in cash from the customer now.\n\nOnly press OK once you have the money in hand.`,
        `కస్టమర్ నుండి ఇప్పుడు ₹${due} నగదు తీసుకోండి.\n\nడబ్బు చేతికి అందిన తర్వాతే OK నొక్కండి.`,
      ))
      if (!ok) return
    }

    setOtpError((m) => ({ ...m, [id]: '' }))
    setBusyId(id)
    const res = await callOrderAction(id, 'deliver', { otp, ...(due > 0 ? { cashCollected: true } : {}) })
    setBusyId(null)
    if (!res.ok) {
      setOtpError((m) => ({ ...m, [id]: res.error }))
      return
    }
    setOtpInputs((m) => ({ ...m, [id]: '' }))
    await refresh()
  }

  if (!rider) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-green-700 border-t-transparent rounded-full animate-spin" />
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 pb-16">
      <div className="bg-green-900 px-4 pt-6 pb-10">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-green-300 text-xs">{L('Delivery partner', 'డెలివరీ పార్ట్నర్')}</p>
            <h1 className="text-white text-xl font-extrabold leading-tight truncate">{rider.name || rider.phone}</h1>
            <p className="text-green-400 text-xs mt-0.5">
              {rider.vehicle_type ? `${rider.vehicle_type} · ` : ''}{rider.vehicle_number ?? ''}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2 flex-shrink-0">
            <Link href="/rider/complaints" className="inline-flex items-center gap-1 bg-amber-400 text-green-950 text-xs font-bold px-3 py-1.5 rounded-full shadow-md active:bg-amber-500 whitespace-nowrap">
              {L('🛟 Log a Complaint', 'ఫిర్యాదు')}
            </Link>
            <button
              onClick={handleLogout}
              className="text-green-200 text-xs underline whitespace-nowrap"
            >
              {L('Log out', 'లాగౌట్')}
            </button>
            <Link href="/delete-account?as=rider" className="text-green-300/80 text-[11px] underline whitespace-nowrap">
              {L('Delete account', 'ఖాతా తొలగించండి')}
            </Link>
            <Link href="/terms" className="text-green-300/80 text-[11px] underline whitespace-nowrap">
              {L('Terms', 'నిబంధనలు')}
            </Link>
            <Link href="/privacy" className="text-green-300/80 text-[11px] underline whitespace-nowrap">
              {L('Privacy', 'గోప్యత')}
            </Link>
          </div>
        </div>
      </div>

      <div className="px-4 -mt-6 space-y-4 max-w-lg mx-auto">
        <div className="bg-white rounded-2xl border border-gray-100 p-1.5 flex gap-1.5 shadow-sm">
          <button
            onClick={() => setTab('available')}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-colors ${
              tab === 'available' ? 'bg-green-700 text-white' : 'bg-white text-gray-600 active:bg-gray-50'
            }`}
          >
            {L('Available', 'అందుబాటులో')} ({available.length})
          </button>
          <button
            onClick={() => setTab('mine')}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-colors ${
              tab === 'mine' ? 'bg-green-700 text-white' : 'bg-white text-gray-600 active:bg-gray-50'
            }`}
          >
            {L('My deliveries', 'నా డెలివరీలు')} ({mine.length})
          </button>
          <button
            onClick={() => setTab('history')}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-colors ${
              tab === 'history' ? 'bg-green-700 text-white' : 'bg-white text-gray-600 active:bg-gray-50'
            }`}
          >
            {L('History', 'చరిత్ర')} ({history.length})
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            <p className="text-xs text-red-700 font-semibold">{error}</p>
          </div>
        )}

        {loading ? (
          <div className="text-center py-10">
            <div className="w-8 h-8 border-4 border-green-700 border-t-transparent rounded-full animate-spin mx-auto" />
          </div>
        ) : tab === 'available' ? (
          available.length === 0 ? (
            <div className="text-center py-10 px-5 bg-white rounded-2xl border border-gray-100">
              <div className="text-5xl mb-3">📭</div>
              <p className="font-semibold text-gray-700 text-sm">{L('No deliveries waiting right now', 'ఇప్పుడు ఏ ఆర్డర్‌లు లేవు')}</p>
              <div className="mt-5 text-left bg-gray-50 border border-gray-100 rounded-xl p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-gray-700 uppercase tracking-wide">
                  A delivery shows up here when:
                </p>
                <p className="text-xs text-gray-600 leading-snug">
                  1. A buyer places an order and chooses <span className="font-bold">{L('Home Delivery', 'ఇంటికి డెలివరీ')}</span> in the cart.
                </p>
                <p className="text-xs text-gray-600 leading-snug">
                  2. The farmer <span className="font-bold">approves</span> the order (or, for UPI, marks payment received).
                </p>
                <p className="text-xs text-gray-600 leading-snug">
                  3. No other rider has taken it yet.
                </p>
              </div>
              <button
                onClick={() => { setLoading(true); void refresh() }}
                className="mt-4 text-xs font-bold text-green-700 underline"
              >
                {L('Refresh', 'రిఫ్రెష్')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {available.map((o) => (
                <AvailableCard
                  key={o.id}
                  order={o}
                  onAccept={() => handleAccept(o.id)}
                  busy={busyId === o.id}
                />
              ))}
            </div>
          )
        ) : tab === 'mine' ? (
          mine.length === 0 ? (
            <div className="text-center py-14 bg-white rounded-2xl border border-gray-100">
              <div className="text-5xl mb-3">🛵</div>
              <p className="font-semibold text-gray-500 text-sm">{L('No active deliveries', 'ఏ యాక్టివ్ డెలివరీలు లేవు')}</p>
              <p className="text-xs text-gray-400 mt-1">{L('Accept an order from the Available tab', 'అందుబాటు ట్యాబ్ నుండి ఆర్డర్ తీసుకోండి')}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {mine.map((o) => (
                <MyOrderCard
                  key={o.id}
                  order={o}
                  busy={busyId === o.id}
                  otp={otpInputs[o.id] ?? ''}
                  onOtpChange={(v) => setOtpInputs((m) => ({ ...m, [o.id]: v }))}
                  otpError={otpError[o.id]}
                  onPickup={() => handlePickup(o.id)}
                  onOutForDelivery={() => handleOutForDelivery(o.id)}
                  onDeliver={() => handleDeliver(o.id)}
                />
              ))}
            </div>
          )
        ) : history.length === 0 ? (
          <div className="text-center py-14 bg-white rounded-2xl border border-gray-100">
            <div className="text-5xl mb-3">📜</div>
            <p className="font-semibold text-gray-500 text-sm">{L('No completed deliveries yet', 'ఇంకా పూర్తి చేసిన డెలివరీలు లేవు')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="bg-gradient-to-br from-emerald-50 to-green-50 border border-emerald-200 rounded-2xl px-4 py-3">
              <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide">{L('Completed', 'పూర్తయినవి')}</p>
              <p className="text-lg font-extrabold text-emerald-900">{history.length} {history.length === 1 ? 'delivery' : 'deliveries'}</p>
            </div>
            {history.map((o) => (
              <HistoryCard key={o.id} order={o} />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}

// Header shared by all three cards. A single-line job reads exactly as it
// always did; a multi-line job leads with the item count and lists what's in
// the bag, because that is one collection and one handover — not N deliveries.
function JobHeader({ order }: { order: { itemCount: number; items: JobItem[]; total_price: number | null } }) {
  const { L } = useLang()
  const first = order.items[0]

  if (order.itemCount <= 1) {
    return (
      <div className="min-w-0">
        <p className="font-extrabold text-gray-900 text-sm leading-tight">
          {first?.produce_name || 'Order'}
        </p>
        <p className="text-xs text-gray-500 mt-0.5">
          {first?.quantity ?? 0} {first?.unit || 'kg'}
          {first?.total_price ? ` · ₹${first.total_price}` : ''}
        </p>
      </div>
    )
  }

  return (
    <div className="min-w-0">
      <p className="font-extrabold text-gray-900 text-sm leading-tight">
        {order.itemCount} {L('items', 'వస్తువులు')}
        {order.total_price ? ` · ₹${order.total_price}` : ''}
      </p>
      <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mt-0.5">
        {L('One pickup · one delivery', 'ఒకే పికప్ · ఒకే డెలివరీ')}
      </p>
      <ul className="mt-1.5 space-y-0.5">
        {order.items.map((it) => (
          <li key={it.id} className="text-xs text-gray-600 flex items-baseline justify-between gap-2">
            <span className="truncate">{it.produce_name || 'Item'}</span>
            <span className="whitespace-nowrap text-gray-500">
              {it.quantity ?? 0} {it.unit || 'kg'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function AvailableCard({
  order,
  onAccept,
  busy,
}: {
  order: AvailableOrder
  onAccept: () => void
  busy: boolean
}) {
  const { L } = useLang()
  const isCod = order.payment_method === 'cod'
  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
      <div className="p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <JobHeader order={order} />
          {isCod ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 whitespace-nowrap">
              Collect ₹{(order.total_price ?? 0) + (order.delivery_fee ?? 0)} {L('cash', 'నగదు')}
            </span>
          ) : (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-800 whitespace-nowrap">
              {L('Harvest paid', 'కోత చెల్లించబడింది')}
            </span>
          )}
        </div>

        <div className="border-t border-gray-100 pt-2 space-y-1.5">
          <p className="text-xs">
            <span className="font-bold text-green-800">{L('🧑‍🌾 Pickup', 'పికప్:')}</span>{' '}
            {order.farmer ? `${order.farmer.name} · ${order.farmer.village}` : 'Farmer'}
          </p>
          {order.farmer?.farm_address && (
            <p className="text-xs text-gray-700 leading-snug whitespace-pre-line pl-5">
              {order.farmer.farm_address}
            </p>
          )}
          <p className="text-xs">
            <span className="font-bold text-blue-800">{L('📍 Drop area', 'డెలివరీ:')}</span>{' '}
            {order.delivery_pincode || L('Within mandal', 'మండలంలో')}
          </p>
          <p className="text-[10px] text-gray-400 leading-snug">
            {L('Full address & phone numbers shown after you accept.', 'మీరు అంగీకరించిన తర్వాత పూర్తి చిరునామా & ఫోన్ నంబర్‌లు చూపుతాము.')}
          </p>
        </div>

        <button
          onClick={onAccept}
          disabled={busy}
          className="w-full mt-1 bg-green-700 text-white font-bold py-3 rounded-xl text-sm active:bg-green-800 disabled:opacity-50"
        >
          {busy ? L('Accepting...', 'అంగీకరిస్తోంది...') : L('✓ Accept this delivery', 'ఈ డెలివరీ తీసుకోండి')}
        </button>
      </div>
    </div>
  )
}

function MyOrderCard({
  order,
  busy,
  otp,
  onOtpChange,
  otpError,
  onPickup,
  onOutForDelivery,
  onDeliver,
}: {
  order: MyOrder
  busy: boolean
  otp: string
  onOtpChange: (v: string) => void
  otpError?: string
  onPickup: () => void
  onOutForDelivery: () => void
  onDeliver: () => void
}) {
  const { L } = useLang()
  const isCod = order.payment_method === 'cod'
  const statusLabel =
    order.delivery_status === 'assigned' ? L('Go pick up', 'పికప్ చేయండి')
      : order.delivery_status === 'picked_up' ? L('Picked up', 'తీసుకున్నారు')
      : L('Out for delivery', 'డెలివరీలో')
  const statusColor =
    order.delivery_status === 'assigned' ? 'bg-amber-100 text-amber-800'
      : order.delivery_status === 'picked_up' ? 'bg-blue-100 text-blue-800'
      : 'bg-purple-100 text-purple-800'

  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <JobHeader order={order} />
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${statusColor} whitespace-nowrap`}>
            {statusLabel}
          </span>
        </div>

        {/* Part-paid COD: the buyer already prepaid a deposit online, so the
            rider must collect the BALANCE, not the full price. Falls back to the
            full amount for legacy COD orders placed before deposits existed
            (cod_balance_due null). Getting this wrong over-charges the customer
            at the door. */}
        {isCod && (order.cod_balance_due ?? 0) > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs">
            <span className="font-bold text-amber-900">💵 {L('Collect', 'వసూలు')} ₹{order.cod_balance_due}</span> {L('in cash from the customer.', 'కస్టమర్ నుండి నగదు తీసుకోండి.')}
            <span className="block text-[10px] text-amber-800 mt-0.5">
              {L('They already paid a deposit online — take only this balance.', 'వారు ఇప్పటికే ఆన్‌లైన్‌లో డిపాజిట్ చెల్లించారు — ఈ బ్యాలెన్స్ మాత్రమే తీసుకోండి.')}
            </span>
          </div>
        )}
        {isCod && order.cod_balance_due == null && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs">
            <span className="font-bold text-amber-900">💵 {L('Collect', 'వసూలు')} ₹{(order.total_price ?? 0) + (order.delivery_fee ?? 0)}</span> {L('in cash from the customer', 'కస్టమర్ నుండి నగదు తీసుకోండి')}
            {(order.delivery_fee ?? 0) > 0 && L(` (₹${order.total_price ?? 0} harvest + ₹${order.delivery_fee} delivery)`, ` (₹${order.total_price ?? 0} కోత + ₹${order.delivery_fee} డెలివరీ)`)}
            .
          </div>
        )}
        {/* Prepaid order — nothing changes hands at the door. The delivery
            charge is collected at checkout (see /api/orders/cashfree/create,
            which adds delivery_fee to the amount charged), so asking the
            customer for it again would charge them twice. How the rider is then
            paid is settled outside the app and is deliberately not shown here.
            Said positively rather than just hidden: the rider needs to know not
            to ask. */}
        {!isCod && (
          <div className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs">
            <span className="font-bold text-gray-800">✓ {L('Nothing to collect', 'వసూలు చేయవలసినది లేదు')}</span>{' '}
            {L('— the customer already paid online, delivery charge included.', '— కస్టమర్ ఇప్పటికే ఆన్‌లైన్‌లో చెల్లించారు, డెలివరీ ఛార్జీతో సహా.')}
          </div>
        )}

        {/* Pickup details */}
        {order.farmer && (
          <div className="border border-green-100 bg-green-50 rounded-xl px-3 py-2.5 space-y-1">
            <p className="text-[10px] font-bold text-green-800 uppercase tracking-wide">{L('Pickup from', 'పికప్')}</p>
            <p className="text-sm font-bold text-gray-900">{order.farmer.name}</p>
            <p className="text-xs text-gray-600">{order.farmer.village}</p>
            {order.farmer.farm_address && (
              <p className="text-xs text-gray-700 leading-snug whitespace-pre-line mt-1">
                📍 {order.farmer.farm_address}
              </p>
            )}
            {order.farmer.phone && (
              <a
                href={`tel:${order.farmer.phone}`}
                className="inline-flex items-center gap-1 mt-1 text-xs font-bold text-green-700 underline"
              >
                📞 {L('Call farmer', 'రైతుకు ఫోన్')} · {order.farmer.phone}
              </a>
            )}
          </div>
        )}

        {/* Drop details */}
        <div className="border border-blue-100 bg-blue-50 rounded-xl px-3 py-2.5 space-y-1">
          <p className="text-[10px] font-bold text-blue-800 uppercase tracking-wide">{L('Deliver to', 'డెలివరీ')}</p>
          <p className="text-sm font-bold text-gray-900">{order.buyer_name || 'Customer'}</p>
          {order.delivery_address && (
            <p className="text-xs text-gray-700 leading-snug whitespace-pre-line">{order.delivery_address}</p>
          )}
          {order.delivery_city && (
            <p className="text-xs text-gray-600">🏙️ {order.delivery_city}</p>
          )}
          {order.delivery_landmark && (
            <p className="text-xs text-gray-600">📍 {order.delivery_landmark}</p>
          )}
          {order.delivery_pincode && (
            <p className="text-xs text-gray-600">PIN: {order.delivery_pincode}</p>
          )}
          {order.buyer_phone && (
            <a
              href={`tel:${order.buyer_phone}`}
              className="inline-flex items-center gap-1 mt-1 text-xs font-bold text-blue-700 underline"
            >
              📞 {L('Call customer', 'కస్టమర్‌కు ఫోన్')} · {order.buyer_phone}
            </a>
          )}
          {order.delivery_alt_phone && order.delivery_alt_phone !== order.buyer_phone && (
            <a
              href={`tel:${order.delivery_alt_phone}`}
              className="block text-xs font-semibold text-blue-700 underline"
            >
              Alt: {order.delivery_alt_phone}
            </a>
          )}
        </div>

        {/* Action */}
        {order.delivery_status === 'assigned' && (
          <button
            onClick={onPickup}
            disabled={busy}
            className="w-full bg-green-700 text-white font-bold py-3 rounded-xl text-sm active:bg-green-800 disabled:opacity-50"
          >
            {busy ? L('Updating...', 'అప్‌డేట్ అవుతోంది...') : L('📦 Mark as picked up', 'పికప్ చేశాను')}
          </button>
        )}

        {order.delivery_status === 'picked_up' && (
          <button
            onClick={onOutForDelivery}
            disabled={busy}
            className="w-full bg-blue-600 text-white font-bold py-3 rounded-xl text-sm active:bg-blue-700 disabled:opacity-50"
          >
            {busy ? L('Updating...', 'అప్‌డేట్ అవుతోంది...') : L('🛵 Out for delivery', 'డెలివరీకి బయలుదేరాను')}
          </button>
        )}

        {order.delivery_status === 'out_for_delivery' && (
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-700 uppercase tracking-wide block">
              {L('4-digit code from customer', 'కస్టమర్ నుండి 4-అంకెల కోడ్')}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={4}
              value={otp}
              onChange={(e) => onOtpChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="0000"
              className="w-full border border-gray-200 rounded-xl px-4 py-3 text-2xl font-mono font-bold tracking-widest text-center focus:border-green-500 focus:outline-none"
            />
            {otpError && (
              <p className="text-xs text-red-700 font-semibold">{otpError}</p>
            )}
            <button
              onClick={onDeliver}
              disabled={busy}
              className="w-full bg-green-700 text-white font-bold py-3 rounded-xl text-sm active:bg-green-800 disabled:opacity-50"
            >
              {busy ? L('Confirming...', 'నిర్ధారిస్తోంది...') : L('✓ Confirm delivered', 'డెలివరీ నిర్ధారించు')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function HistoryCard({ order }: { order: HistoryOrder }) {
  const when = order.delivered_at ? new Date(order.delivered_at) : null
  const dateLabel = when
    ? when.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—'
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <JobHeader order={order} />
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-800 whitespace-nowrap">
          ✓ Delivered
        </span>
      </div>

      <div className="border-t border-gray-100 pt-2 text-xs">
        <div className="min-w-0">
          {order.farmer && (
            <p className="text-gray-600 truncate">🧑‍🌾 {order.farmer.name} · {order.farmer.village}</p>
          )}
          {order.buyer_name && (
            <p className="text-gray-600 truncate">🏠 {order.buyer_name}{order.delivery_pincode ? ` · ${order.delivery_pincode}` : ''}</p>
          )}
          <p className="text-gray-400 mt-0.5">{dateLabel}</p>
        </div>
      </div>
    </div>
  )
}
