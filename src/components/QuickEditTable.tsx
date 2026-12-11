'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { navKindFor } from '@/lib/bottomNav'
import { formatQty } from '@/lib/saleStep'
import { isBigPriceChange, isBlank, type QuickEditRow } from '@/lib/quickEdit'

/* Quick edit (2026-12-10): every produce on one screen with Price, Wholesale
 * price and Stock boxes, and one "Save all". Shared by the seller dashboard
 * and the moderator (parity); `endpoint` decides whose produce it is. Only
 * changed boxes are sent; a box left as it was (or emptied) is no change. */

type Draft = { price: string; wholesalePrice: string; stock: string }
type Msg = { en: string; te: string }
type Result = { id: string; name: string; ok: boolean; changed: boolean; error?: Msg; warning?: Msg; row?: QuickEditRow }

const str = (n: number | null) => (n == null ? '' : formatQty(n))
const draftOf = (r: QuickEditRow): Draft => ({ price: str(r.price), wholesalePrice: str(r.wholesalePrice), stock: str(r.stock) })

/** The fields of a row that differ from what is saved (blank = unchanged). */
function changedFields(r: QuickEditRow, d: Draft | undefined): Partial<Record<keyof Draft, string>> {
  if (!d) return {}
  const base = draftOf(r)
  const out: Partial<Record<keyof Draft, string>> = {}
  for (const k of ['price', 'wholesalePrice', 'stock'] as const) {
    if (!isBlank(d[k]) && d[k].trim() !== base[k]) out[k] = d[k].trim()
  }
  return out
}

const plainFetch = (url: string, init?: RequestInit) => fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store' })

export default function QuickEditTable({
  endpoint,
  fetcher = plainFetch,
}: {
  /** GET → { rows }, POST { changes } → { results }. May carry ?farmerId=. */
  endpoint: string
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>
}) {
  const { L } = useLang()
  // The app's bottom menu bar (BottomNav, fixed, 72px) covers anything fixed
  // at bottom: 0, so the Save bar sits just above it on pages that have it.
  const aboveNav = navKindFor(usePathname()) !== null
  const [rows, setRows] = useState<QuickEditRow[]>([])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  // L and fetcher are new functions on every render; read them through refs
  // so loading runs once per endpoint, not on every render.
  const LRef = useRef(L)
  LRef.current = L
  const fetchRef = useRef(fetcher)
  fetchRef.current = fetcher

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const res = await fetchRef.current(endpoint)
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'load failed')
      const list = (json.rows ?? []) as QuickEditRow[]
      setRows(list)
      setDrafts(Object.fromEntries(list.map((r) => [r.id, draftOf(r)])))
      setErrors({})
    } catch (e) {
      const L0 = LRef.current
      setLoadError((e as Error).message === 'load failed' ? L0('Could not load your produce.', 'మీ ఉత్పత్తులు లోడ్ కాలేదు.') : (e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [endpoint])

  useEffect(() => { void load() }, [load])

  // "Set older harvests to 0" ticks, per produce.
  const [clearOlder, setClearOlder] = useState<Record<string, boolean>>({})
  const changes = useMemo(
    () => rows
      .map((r) => ({ row: r, fields: changedFields(r, drafts[r.id]), clear: !!clearOlder[r.id] && r.olderStock > 0 }))
      .filter((c) => Object.keys(c.fields).length > 0 || c.clear),
    [rows, drafts, clearOlder],
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows
  }, [rows, search])

  const setField = (id: string, k: keyof Draft, v: string) => {
    setDrafts((d) => ({ ...d, [id]: { ...d[id], [k]: v } }))
    setNotice('')
    if (errors[id]) setErrors((e) => { const n = { ...e }; delete n[id]; return n })
  }

  async function saveAll() {
    if (!changes.length || saving) return
    // A big jump is usually a typing mistake (₹40 → ₹400): ask first.
    const big = changes.flatMap(({ row, fields }) => [
      ...(fields.price !== undefined && isBigPriceChange(row.price, fields.price) ? [`${row.name}: ₹${str(row.price)} → ₹${fields.price}`] : []),
      ...(fields.wholesalePrice !== undefined && isBigPriceChange(row.wholesalePrice, fields.wholesalePrice) ? [`${row.name} (${L('wholesale', 'హోల్‌సేల్')}): ₹${str(row.wholesalePrice)} → ₹${fields.wholesalePrice}`] : []),
    ])
    if (big.length && !window.confirm(`${L('Big price change. Are you sure?', 'ధరలో పెద్ద మార్పు. మీరు ఖచ్చితంగా ఉన్నారా?')}\n\n${big.join('\n')}`)) return

    setSaving(true)
    setNotice('')
    try {
      const res = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `expected` = what this screen showed, so a sale (or another editor)
        // since the page loaded is reported instead of overwritten.
        body: JSON.stringify({
          changes: changes.map(({ row, fields, clear }) => ({
            id: row.id,
            ...fields,
            expected: Object.fromEntries(Object.keys(fields).map((k) => [k, row[k as keyof Draft]])),
            ...(clear ? { clearOlder: true } : {}),
          })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { setNotice(json?.error || L('Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.')); return }
      const results = (json.results ?? []) as Result[]
      const updated = new Map(results.filter((r) => r.row).map((r) => [r.id, r.row as QuickEditRow]))
      setRows((rs) => rs.map((r) => updated.get(r.id) ?? r))
      const failed = results.filter((r) => !r.ok)
      setErrors(Object.fromEntries([
        ...results.filter((r) => r.ok && r.warning).map((r) => [r.id, L((r.warning as Msg).en, (r.warning as Msg).te)]),
        ...failed.map((r) => [r.id, r.error ? L(r.error.en, r.error.te) : L('Not saved.', 'సేవ్ కాలేదు.')]),
      ]))
      setClearOlder((c) => {
        const n = { ...c }
        for (const r of results) if (r.ok) delete n[r.id]
        return n
      })
      // Saved rows show their new values; failed rows keep what was typed.
      setDrafts((d) => {
        const n = { ...d }
        for (const r of results) if (r.ok && r.row) n[r.id] = draftOf(r.row)
        return n
      })
      const done = results.filter((r) => r.ok && r.changed).length
      setNotice(
        failed.length
          ? L(`${done} updated, ${failed.length} not saved (see red rows).`, `${done} అప్‌డేట్ అయ్యాయి, ${failed.length} సేవ్ కాలేదు (ఎరుపు వరుసలు చూడండి).`)
          : L(`${done} items updated.`, `${done} అంశాలు అప్‌డేట్ అయ్యాయి.`),
      )
    } catch {
      setNotice(L('No connection. Please try again.', 'కనెక్షన్ లేదు. మళ్లీ ప్రయత్నించండి.'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="text-sm text-gray-500 p-4">{L('Loading…', 'లోడ్ అవుతోంది…')}</p>
  if (loadError) {
    return (
      <div className="p-4 space-y-2">
        <p className="text-sm text-red-600">{loadError}</p>
        <button onClick={() => void load()} className="text-sm font-bold text-green-700 underline">{L('Try again', 'మళ్లీ ప్రయత్నించండి')}</button>
      </div>
    )
  }
  if (!rows.length) return <p className="text-sm text-gray-500 p-4">{L('No produce yet. Add produce first.', 'ఇంకా ఉత్పత్తులు లేవు. ముందుగా ఉత్పత్తి చేర్చండి.')}</p>

  const box = 'w-full border rounded-lg px-2 py-2 text-sm text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-green-500'

  return (
    <div className="pb-28">
      <p className="text-xs text-gray-500 mb-3">
        {L(
          'Change the price or stock and tap "Save all". Changed boxes turn yellow. An empty box keeps the old value.',
          'ధర లేదా స్టాక్ మార్చి "అన్నీ సేవ్ చేయి" నొక్కండి. మార్చిన బాక్సులు పసుపు రంగులోకి మారుతాయి. ఖాళీ బాక్స్ పాత విలువనే ఉంచుతుంది.',
        )}
      </p>
      {rows.length > 8 && (
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={L('Search produce', 'ఉత్పత్తి వెతకండి')}
          className="w-full border rounded-xl px-3 py-2 text-sm mb-3"
        />
      )}

      <ul className="space-y-2">
        {visible.map((r) => {
          const d = drafts[r.id] ?? draftOf(r)
          const changed = changedFields(r, d)
          const err = errors[r.id]
          const cls = (k: keyof Draft) => `${box} ${changed[k] !== undefined ? 'bg-yellow-100 border-yellow-400' : 'bg-white border-gray-300'}`
          const soldOut = r.stock !== null && r.stock <= 0
          return (
            <li key={r.id} className={`bg-white rounded-xl border p-3 ${err ? 'border-red-400 bg-red-50' : 'border-gray-200'}`}>
              <div className="flex items-baseline justify-between gap-2 mb-2">
                <p className="font-bold text-sm text-gray-900 truncate">{r.name}</p>
                {soldOut && <span className="text-[10px] font-bold text-red-600 flex-shrink-0">{L('Sold out', 'అమ్ముడైపోయింది')}</span>}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {r.saleMode !== 'wholesale' ? (
                  <label className="text-[11px] text-gray-500">
                    {L('Price', 'ధర')} ₹ / {r.packLabel ? L(`${r.packLabel} pack`, `${r.packLabel} ప్యాక్`) : r.unit}
                    <input inputMode="decimal" value={d.price} onChange={(e) => setField(r.id, 'price', e.target.value)} className={cls('price')} />
                  </label>
                ) : <div />}
                {r.saleMode !== 'retail' ? (
                  <label className="text-[11px] text-gray-500">
                    {L('Wholesale', 'హోల్‌సేల్')} ₹ / {r.wholesalePackLabel ? L(`${r.wholesalePackLabel} pack`, `${r.wholesalePackLabel} ప్యాక్`) : r.unit}
                    <input inputMode="decimal" value={d.wholesalePrice} onChange={(e) => setField(r.id, 'wholesalePrice', e.target.value)} className={cls('wholesalePrice')} />
                  </label>
                ) : <div />}
                <label className="text-[11px] text-gray-500">
                  {L('Stock', 'స్టాక్')} ({r.unit})
                  <input inputMode="decimal" value={d.stock} onChange={(e) => setField(r.id, 'stock', e.target.value)} className={cls('stock')} />
                </label>
              </div>
              {r.olderStock > 0 && (
                <div className="mt-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
                  <p>
                    {L(
                      `+${formatQty(r.olderStock)} ${r.unit} more in ${r.olderCount} older harvest${r.olderCount > 1 ? 's' : ''}. Buyers can buy this too.`,
                      `పాత ${r.olderCount} కోత(ల)లో ఇంకా ${formatQty(r.olderStock)} ${r.unit} ఉంది. కొనుగోలుదారులు దీన్ని కూడా కొనగలరు.`,
                    )}
                  </p>
                  <label className="flex items-center gap-1.5 mt-1 font-bold">
                    <input
                      type="checkbox"
                      checked={!!clearOlder[r.id]}
                      onChange={(e) => { setClearOlder((c) => ({ ...c, [r.id]: e.target.checked })); setNotice('') }}
                    />
                    {L('Set older harvests to 0 (stock above is all I have)', 'పాత కోతలను 0 చేయి (పైన స్టాక్ మాత్రమే నా దగ్గర ఉంది)')}
                  </label>
                </div>
              )}
              {err && <p className="text-xs text-red-600 mt-2">{err}</p>}
            </li>
          )
        })}
      </ul>

      <div
        className="fixed inset-x-0 bg-white border-t border-gray-200 p-3 z-50 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]"
        style={{ bottom: aboveNav ? 'calc(65px + env(safe-area-inset-bottom, 0px))' : 0 }}
      >
        <div className="max-w-2xl mx-auto">
          {notice && <p className="text-xs text-center text-gray-700 mb-2">{notice}</p>}
          <button
            onClick={() => void saveAll()}
            disabled={!changes.length || saving}
            className="w-full bg-green-700 text-white font-bold rounded-xl py-3 text-sm disabled:bg-white disabled:text-green-800 disabled:border-2 disabled:border-dashed disabled:border-green-600"
          >
            {saving
              ? L('Saving…', 'సేవ్ అవుతోంది…')
              : changes.length
                ? L(`Save all (${changes.length})`, `అన్నీ సేవ్ చేయి (${changes.length})`)
                : L('Save all — change a price or stock first', 'అన్నీ సేవ్ చేయి — ముందు ధర లేదా స్టాక్ మార్చండి')}
          </button>
        </div>
      </div>
    </div>
  )
}
