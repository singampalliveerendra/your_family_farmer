'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { formatQty } from '@/lib/saleStep'
import type { QuickEditRow } from '@/lib/quickEdit'
import {
  findTemplate, formatKey, guessColumns, guessHeaderRow, matchRows, normName, readGodhanWorkbook, readRows, toChanges,
  type ColumnMap, type ImportRow, type Matched, type SheetGrid,
} from '@/lib/excelImport'
import { colLetters } from '@/lib/xlsxLetters'

/* Excel download / upload for the quick edit (2026-12-10, part 2). Upload →
 * (own sheet: pick columns) → match names → preview (checked by the server,
 * nothing saved) → Confirm. Matching of an own sheet is remembered. */

type Msg = { en: string; te: string }
type Result = { id: string; name: string; ok: boolean; changed: boolean; error?: Msg; row?: QuickEditRow }
type Mapping = { formats?: Record<string, Record<string, unknown>>; aliases?: Record<string, string> }
type Step = 'idle' | 'columns' | 'match' | 'preview' | 'done'

const NONE = -1
const plainFetch = (url: string, init?: RequestInit) => fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store' })
const str = (n: number | null | undefined) => (n == null ? '—' : formatQty(n))

export default function ExcelImport({
  endpoint,
  excelEndpoint,
  fetcher = plainFetch,
  onSaved,
}: {
  /** The quick-edit API (GET rows + mapping, POST changes). */
  endpoint: string
  /** GET = download, POST = read an upload. */
  excelEndpoint: string
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>
  onSaved: () => void
}) {
  const { L } = useLang()
  const fileRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sheets, setSheets] = useState<SheetGrid[]>([])
  const [produce, setProduce] = useState<QuickEditRow[]>([])
  const [mapping, setMapping] = useState<Mapping>({})
  const [isTemplate, setIsTemplate] = useState(false)
  const [map, setMap] = useState<(ColumnMap & { id?: number }) | null>(null)
  const [picks, setPicks] = useState<Record<string, string>>({}) // normName → listing id | 'skip'
  const [results, setResults] = useState<Result[]>([])
  const [doneText, setDoneText] = useState('')
  // GoDhan (sheet_preset 'godhan'): a third button that reads their workbook as it is.
  const [preset, setPreset] = useState<'godhan' | null>(null)
  const [presetRows, setPresetRows] = useState<ImportRow[] | null>(null)
  const godhanRef = useRef<HTMLInputElement>(null)
  // Stock on older harvests: buyers can buy it too. GoDhan's sheet is their
  // whole stock, so it is cleared by default there (audit 2026-12-11, #2).
  const [clearOlder, setClearOlder] = useState(false)
  const fetchRef = useRef(fetcher)
  fetchRef.current = fetcher

  useEffect(() => {
    let live = true
    fetchRef.current(endpoint)
      .then((r) => r.json())
      .then((j) => { if (live) setPreset(j?.sheetPreset === 'godhan' ? 'godhan' : null) })
      .catch(() => {})
    return () => { live = false }
  }, [endpoint])

  const sheet = useMemo(() => sheets.find((s) => s.name === map?.sheet) ?? null, [sheets, map?.sheet])
  const matched: Matched[] = useMemo(() => {
    const aliases = { ...(mapping.aliases ?? {}), ...picks }
    if (presetRows) return matchRows(presetRows, produce, aliases)
    if (!sheet || !map) return []
    return matchRows(readRows(sheet, map), produce, isTemplate ? {} : aliases)
  }, [sheet, map, produce, mapping.aliases, picks, isTemplate, presetRows])

  function reset() {
    setStep('idle'); setError(''); setSheets([]); setMap(null); setPicks({}); setResults([]); setIsTemplate(false); setPresetRows(null)
    if (fileRef.current) fileRef.current.value = ''
    if (godhanRef.current) godhanRef.current.value = ''
  }

  /** Default columns for a sheet: what was saved for this layout, else a guess. */
  function columnsFor(s: SheetGrid, saved: Mapping): ColumnMap {
    const headerRow = guessHeaderRow(s.rows)
    const remembered = saved.formats?.[formatKey(s, headerRow)] as Partial<ColumnMap> | undefined
    if (remembered && typeof remembered.name === 'number') {
      return { sheet: s.name, headerRow, name: remembered.name, price: remembered.price ?? null, wholesale: remembered.wholesale ?? null, stock: remembered.stock ?? null, priceBasis: remembered.priceBasis === 'pack' ? 'pack' : 'unit' }
    }
    return { sheet: s.name, headerRow, ...guessColumns(s.rows[headerRow] ?? []), priceBasis: 'unit' }
  }

  async function onFile(file: File | undefined, mode: 'any' | 'godhan' = 'any') {
    if (!file) return
    setBusy(true); setError('')
    try {
      const form = new FormData()
      form.append('file', file)
      const [up, cur] = await Promise.all([fetcher(excelEndpoint, { method: 'POST', body: form }), fetcher(endpoint)])
      const upJson = await up.json().catch(() => ({}))
      const curJson = await cur.json().catch(() => ({}))
      if (!up.ok) throw new Error(upJson?.error || L('Could not read the file.', 'ఫైల్ చదవలేకపోయాం.'))
      if (!cur.ok) throw new Error(curJson?.error || L('Could not load your produce.', 'మీ ఉత్పత్తులు లోడ్ కాలేదు.'))
      const list = (upJson.sheets ?? []) as SheetGrid[]
      const saved = (curJson.importMapping ?? {}) as Mapping
      setSheets(list); setProduce((curJson.rows ?? []) as QuickEditRow[]); setMapping(saved); setPicks({}); setPresetRows(null); setClearOlder(false)
      if (mode === 'godhan') {
        const g = readGodhanWorkbook(list)
        if (!g.ok) throw new Error(L(g.error.en, g.error.te))
        setIsTemplate(false); setMap(null); setPresetRows(g.rows); setClearOlder(true); setStep('match')
        return
      }
      const tpl = findTemplate(list)
      if (tpl) { setIsTemplate(true); setMap(tpl); setStep('match'); return }
      setIsTemplate(false)
      // Start on a sheet whose layout was saved before, else the first with a price or stock column.
      const known = list.find((s) => saved.formats?.[formatKey(s, guessHeaderRow(s.rows))])
      const guess = known ?? list.find((s) => { const g = guessColumns(s.rows[guessHeaderRow(s.rows)] ?? []); return g.price !== null || g.stock !== null }) ?? list[0]
      setMap(columnsFor(guess, saved))
      setStep(known ? 'match' : 'columns')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function send(dryRun: boolean) {
    if (!map && !presetRows) return
    // GoDhan's prices are per kg / unit (their sheet's Unit column).
    const { changes, duplicates } = toChanges(matched, presetRows ? 'unit' : (map as ColumnMap).priceBasis, {
      clearOlder: (id) => clearOlder && (produce.find((p) => p.id === id)?.olderStock ?? 0) > 0,
    })
    if (!changes.length) { setError(L('Nothing to update in this file.', 'ఈ ఫైల్‌లో అప్‌డేట్ చేయడానికి ఏమీ లేదు.')); return }
    setBusy(true); setError('')
    try {
      const importMapping = isTemplate ? undefined : presetRows || !sheet || !map
        ? { formats: mapping.formats ?? {}, aliases: { ...(mapping.aliases ?? {}), ...picks } }
        : {
            formats: { ...(mapping.formats ?? {}), [formatKey(sheet, map.headerRow)]: { name: map.name, price: map.price, wholesale: map.wholesale, stock: map.stock, priceBasis: map.priceBasis } },
            aliases: { ...(mapping.aliases ?? {}), ...picks },
          }
      const res = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ changes, dryRun, ...(dryRun ? {} : { importMapping }) }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || L('Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.'))
      const list = (json.results ?? []) as Result[]
      const dupErr: Result[] = duplicates.map((id) => ({
        id, name: produce.find((p) => p.id === id)?.name ?? '', ok: false, changed: false,
        error: { en: 'This produce is in the file more than once. Keep one row.', te: 'ఈ ఉత్పత్తి ఫైల్‌లో ఒకటి కంటే ఎక్కువ సార్లు ఉంది. ఒక వరుస మాత్రమే ఉంచండి.' },
      }))
      setResults([...list, ...dupErr])
      if (dryRun) { setStep('preview'); return }
      const done = list.filter((r) => r.ok && r.changed).length
      const failed = list.filter((r) => !r.ok).length + dupErr.length
      setDoneText(failed
        ? L(`${done} items updated, ${failed} not saved.`, `${done} అంశాలు అప్‌డేట్ అయ్యాయి, ${failed} సేవ్ కాలేదు.`)
        : L(`${done} items updated.`, `${done} అంశాలు అప్‌డేట్ అయ్యాయి.`))
      setStep('done')
      onSaved()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const header = sheet && map ? sheet.rows[map.headerRow] ?? [] : []
  const colOptions = header.map((c, i) => ({ i, label: `${colLetters(i)}: ${c === null ? '' : String(c).slice(0, 40)}` }))
  const anyPack = produce.some((p) => p.packLabel || p.wholesalePackLabel)
  const unmatched = matched.filter((r) => r.how === 'none' && r.name)
  const badRows = matched.filter((r) => r.bad.length)
  const withOlder = produce.filter((p) => p.olderStock > 0 && matched.some((m) => m.listingId === p.id && m.stock !== null))
  const btn = 'rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50'

  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-4 mb-4">
      <h2 className="font-extrabold text-green-800 text-sm mb-1">{L('Update with Excel', 'ఎక్సెల్‌తో అప్‌డేట్ చేయండి')}</h2>

      {step === 'idle' && (
        <>
          <p className="text-xs text-gray-500 mb-3">
            {L('Download your items, change price / stock, upload it back. You can also upload your own Excel.',
              'మీ ఉత్పత్తులు డౌన్‌లోడ్ చేసి, ధర / స్టాక్ మార్చి, మళ్లీ అప్‌లోడ్ చేయండి. మీ సొంత ఎక్సెల్ కూడా అప్‌లోడ్ చేయవచ్చు.')}
          </p>
          <div className="flex gap-2">
            <a href={excelEndpoint} className={`${btn} flex-1 text-center border-2 border-green-700 text-green-700`}>⬇ {L('Download Excel', 'ఎక్సెల్ డౌన్‌లోడ్')}</a>
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={`${btn} flex-1 bg-green-700 text-white`}>
              {busy ? L('Reading…', 'చదువుతోంది…') : `⬆ ${L('Upload Excel', 'ఎక్సెల్ అప్‌లోడ్')}`}
            </button>
          </div>
          <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          {preset === 'godhan' && (
            <>
              <button type="button" disabled={busy} onClick={() => godhanRef.current?.click()} className={`${btn} w-full mt-2 bg-amber-500 text-white`}>
                ⬆ {L('Upload GoDhan sheet', 'GoDhan షీట్ అప్‌లోడ్')}
              </button>
              <p className="text-[11px] text-gray-500 mt-1">
                {L('Google Sheets → File → Download → Microsoft Excel (.xlsx), then upload it here. We read Approved Selling Price and Closing Stock.',
                  'Google Sheets → File → Download → Microsoft Excel (.xlsx), తర్వాత ఇక్కడ అప్‌లోడ్ చేయండి. Approved Selling Price, Closing Stock చదువుతాం.')}
              </p>
              <input ref={godhanRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => void onFile(e.target.files?.[0], 'godhan')} />
            </>
          )}
        </>
      )}

      {step === 'columns' && map && (
        <div className="space-y-3">
          <p className="text-xs text-gray-600">{L('Your own sheet: tell us which columns to read. We remember this for next time.', 'మీ సొంత షీట్: ఏ కాలమ్స్ చదవాలో చెప్పండి. తదుపరి సారి కోసం గుర్తుంచుకుంటాం.')}</p>
          <label className="block text-xs font-semibold text-gray-700">{L('Sheet', 'షీట్')}
            <select className="w-full border rounded-lg px-2 py-2 text-sm mt-1" value={map.sheet}
              onChange={(e) => { const s = sheets.find((x) => x.name === e.target.value); if (s) setMap(columnsFor(s, mapping)) }}>
              {sheets.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          </label>
          {([
            ['name', L('Item name', 'ఉత్పత్తి పేరు'), false],
            ['price', L('Price', 'ధర'), true],
            ['wholesale', L('Wholesale price', 'హోల్‌సేల్ ధర'), true],
            ['stock', L('Stock left', 'మిగిలిన స్టాక్'), true],
          ] as const).map(([key, label, optional]) => (
            <label key={key} className="block text-xs font-semibold text-gray-700">{label}
              <select className="w-full border rounded-lg px-2 py-2 text-sm mt-1" value={map[key] ?? NONE}
                onChange={(e) => { const v = Number(e.target.value); setMap({ ...map, [key]: v === NONE ? (optional ? null : 0) : v }) }}>
                {optional && <option value={NONE}>{L('— not in my sheet —', '— నా షీట్‌లో లేదు —')}</option>}
                {colOptions.map((o) => <option key={o.i} value={o.i}>{o.label}</option>)}
              </select>
            </label>
          ))}
          {anyPack && (
            <fieldset className="text-xs text-gray-700">
              <legend className="font-semibold mb-1">{L('Prices in my sheet are', 'నా షీట్‌లో ధరలు')}</legend>
              <label className="mr-4"><input type="radio" checked={map.priceBasis === 'unit'} onChange={() => setMap({ ...map, priceBasis: 'unit' })} /> {L('per kg / unit', 'కిలో / యూనిట్‌కు')}</label>
              <label><input type="radio" checked={map.priceBasis === 'pack'} onChange={() => setMap({ ...map, priceBasis: 'pack' })} /> {L('per pack', 'ప్యాక్‌కు')}</label>
            </fieldset>
          )}
          <p className="text-[11px] text-gray-500">{L('Stock must be in the same unit as the app (for example kg).', 'స్టాక్ యాప్‌లోని యూనిట్‌లోనే ఉండాలి (ఉదా. kg).')}</p>
          <div className="flex gap-2">
            <button type="button" onClick={reset} className={`${btn} border border-gray-300 text-gray-700`}>{L('Cancel', 'రద్దు')}</button>
            <button type="button" disabled={map.price === null && map.wholesale === null && map.stock === null} onClick={() => setStep('match')} className={`${btn} flex-1 bg-green-700 text-white`}>{L('Next', 'తదుపరి')}</button>
          </div>
        </div>
      )}

      {step === 'match' && (map || presetRows) && (
        <div className="space-y-3">
          <p className="text-xs text-gray-600">
            {L(`${matched.filter((r) => r.listingId).length} rows matched to your produce.`, `${matched.filter((r) => r.listingId).length} వరుసలు మీ ఉత్పత్తులతో సరిపోలాయి.`)}
            {!isTemplate && !presetRows && <button type="button" onClick={() => setStep('columns')} className="ml-2 underline text-green-700">{L('Change columns', 'కాలమ్స్ మార్చండి')}</button>}
          </p>
          {unmatched.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-amber-700">
                {isTemplate
                  ? L('These rows have an Item ID we do not know (changed or deleted produce). They will be skipped.', 'ఈ వరుసల Item ID మాకు తెలియదు (మార్చిన లేదా తొలగించిన ఉత్పత్తి). వీటిని వదిలేస్తాం.')
                  : L('Which produce is each of these? We remember your choice.', 'ఇవి ఒక్కొక్కటి ఏ ఉత్పత్తి? మీ ఎంపికను గుర్తుంచుకుంటాం.')}
              </p>
              {!isTemplate && (
                <button type="button" className="text-xs font-bold text-green-700 underline"
                  onClick={() => setPicks({ ...picks, ...Object.fromEntries(unmatched.filter((r) => !picks[normName(r.name)]).map((r) => [normName(r.name), 'skip'])) })}>
                  {L('Not in the app — skip all the rest', 'యాప్‌లో లేవు — మిగిలినవన్నీ వదిలేయి')}
                </button>
              )}
              {unmatched.map((r) => (
                <div key={r.rowNo} className="flex items-center gap-2 text-xs">
                  <span className="flex-1 truncate">{L('Row', 'వరుస')} {r.rowNo}: <b>{r.name}</b></span>
                  {!isTemplate && (
                    <select className="border rounded-lg px-2 py-1.5 text-xs max-w-[55%]" value={picks[normName(r.name)] ?? ''}
                      onChange={(e) => setPicks({ ...picks, [normName(r.name)]: e.target.value })}>
                      <option value="">{L('Choose…', 'ఎంచుకోండి…')}</option>
                      <option value="skip">{L('Not in the app — skip', 'యాప్‌లో లేదు — వదిలేయి')}</option>
                      {produce.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  )}
                </div>
              ))}
            </div>
          )}
          {badRows.length > 0 && (
            <div className="text-xs text-red-600">
              {badRows.slice(0, 10).map((r) => <p key={r.rowNo}>{L('Row', 'వరుస')} {r.rowNo} ({r.name}): {L('not a number', 'సంఖ్య కాదు')} — {r.bad.join(', ')}</p>)}
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={reset} className={`${btn} border border-gray-300 text-gray-700`}>{L('Cancel', 'రద్దు')}</button>
            <button type="button" disabled={busy} onClick={() => void send(true)} className={`${btn} flex-1 bg-green-700 text-white`}>{busy ? L('Checking…', 'తనిఖీ…') : L('Check changes', 'మార్పులు చూడండి')}</button>
          </div>
          {withOlder.length > 0 && (
            <label className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
              <input type="checkbox" className="mt-0.5" checked={clearOlder} onChange={(e) => setClearOlder(e.target.checked)} />
              <span>
                {L(
                  `${withOlder.length} item(s) also have stock in older harvests (${withOlder.slice(0, 3).map((p) => p.name).join(', ')}${withOlder.length > 3 ? '…' : ''}). Set those to 0, so the sheet's stock is all buyers can buy.`,
                  `${withOlder.length} అంశాలకు పాత కోతల్లో కూడా స్టాక్ ఉంది (${withOlder.slice(0, 3).map((p) => p.name).join(', ')}${withOlder.length > 3 ? '…' : ''}). వాటిని 0 చేయండి, అప్పుడు షీట్ స్టాక్ మాత్రమే అమ్ముడవుతుంది.`,
                )}
              </span>
            </label>
          )}
        </div>
      )}

      {step === 'preview' && (
        <div className="space-y-3">
          <PreviewList results={results} produce={produce} L={L} />
          <div className="flex gap-2">
            <button type="button" onClick={reset} className={`${btn} border border-gray-300 text-gray-700`}>{L('Cancel', 'రద్దు')}</button>
            <button type="button" disabled={busy || !results.some((r) => r.ok && r.changed)} onClick={() => void send(false)} className={`${btn} flex-1 bg-green-700 text-white`}>
              {busy ? L('Saving…', 'సేవ్ అవుతోంది…') : L(`Confirm ${results.filter((r) => r.ok && r.changed).length} changes`, `${results.filter((r) => r.ok && r.changed).length} మార్పులు నిర్ధారించండి`)}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-2">
          <p className="text-sm font-bold text-green-700">✓ {doneText}</p>
          {results.some((r) => !r.ok) && <PreviewList results={results.filter((r) => !r.ok)} produce={produce} L={L} />}
          <button type="button" onClick={reset} className={`${btn} border border-gray-300 text-gray-700`}>{L('Done', 'పూర్తి')}</button>
        </div>
      )}

      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </section>
  )
}

function PreviewList({ results, produce, L }: { results: Result[]; produce: QuickEditRow[]; L: (en: string, te: string) => string }) {
  const before = new Map(produce.map((p) => [p.id, p]))
  const changed = results.filter((r) => r.ok && r.changed)
  const failed = results.filter((r) => !r.ok)
  const same = results.filter((r) => r.ok && !r.changed).length
  const diff = (a: number | null | undefined, b: number | null | undefined, label: string) =>
    a === b ? null : <span className="mr-3">{label} {str(a)} → <b>{str(b)}</b></span>
  return (
    <div className="space-y-2">
      {changed.length > 0 && <p className="text-xs font-semibold text-gray-700">{L(`${changed.length} will change:`, `${changed.length} మారతాయి:`)}</p>}
      <ul className="space-y-1">
        {changed.map((r) => {
          const b = before.get(r.id)
          return (
            <li key={r.id} className="text-xs bg-yellow-50 border border-yellow-200 rounded-lg px-2 py-1.5">
              <p className="font-bold">{r.name}</p>
              {diff(b?.price, r.row?.price, '₹')}
              {diff(b?.wholesalePrice, r.row?.wholesalePrice, L('Wholesale ₹', 'హోల్‌సేల్ ₹'))}
              {diff(b?.stock, r.row?.stock, L('Stock', 'స్టాక్'))}
            </li>
          )
        })}
        {failed.map((r) => (
          <li key={r.id} className="text-xs bg-red-50 border border-red-200 rounded-lg px-2 py-1.5">
            <p className="font-bold">{r.name}</p>
            <p className="text-red-600">{r.error ? L(r.error.en, r.error.te) : L('Not saved.', 'సేవ్ కాలేదు.')}</p>
          </li>
        ))}
      </ul>
      {same > 0 && <p className="text-[11px] text-gray-500">{L(`${same} rows have no change.`, `${same} వరుసల్లో మార్పు లేదు.`)}</p>}
    </div>
  )
}
