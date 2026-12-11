/*
 * Excel upload (client card "Bulk update price & stock", part 2, 2026-12-10).
 * Pure helpers shared by the browser (matching screen) and the server
 * (template download). Two kinds of file:
 *   1. Our download ("Go Grameen" sheet, an Item ID column): read directly.
 *   2. The seller's own sheet: they pick the sheet and the Name / Price /
 *      Wholesale / Stock columns once, match the names the app can't, and the
 *      app remembers both (farmers.import_mapping) for the next upload.
 * The rows then go through the quick edit's rules (quickEdit.ts).
 */
import type { QuickEditChange, QuickEditRow } from '@/lib/quickEdit'

export type Cell = string | number | null
export type SheetGrid = { name: string; rows: Cell[][] }

// ── Our template ────────────────────────────────────────────────────

export const TEMPLATE_SHEET = 'Go Grameen'
export const TEMPLATE_HEADERS = {
  id: 'Item ID (do not change)',
  name: 'Produce',
  unit: 'Unit',
  priceFor: 'Price for',
  price: 'Price (₹)',
  wholesaleFor: 'Wholesale price for',
  wholesale: 'Wholesale price (₹)',
  stock: 'Stock',
  // Hidden columns: the values at download time. Untouched cells then count
  // as "no change", and a value that moved since (an order sold stock) is
  // caught instead of overwritten (audit 2026-12-11).
  basePrice: 'Original price (do not change)',
  baseWholesale: 'Original wholesale price (do not change)',
  baseStock: 'Original stock (do not change)',
} as const

/** 0-based columns of the hidden "original" values in our download. */
export const TEMPLATE_HIDDEN_COLS = [8, 9, 10]

/** The rows of our download: one per produce, header first. */
export function templateRows(rows: readonly QuickEditRow[]): Cell[][] {
  const H = TEMPLATE_HEADERS
  return [
    [H.id, H.name, H.unit, H.priceFor, H.price, H.wholesaleFor, H.wholesale, H.stock, H.basePrice, H.baseWholesale, H.baseStock],
    ...rows.map((r) => [
      r.id,
      r.name,
      r.unit,
      r.saleMode === 'wholesale' ? 'not sold retail' : r.packLabel ? `1 pack of ${r.packLabel}` : `1 ${r.unit}`,
      r.price,
      r.saleMode === 'retail' ? 'not sold wholesale' : r.wholesalePackLabel ? `1 pack of ${r.wholesalePackLabel}` : `1 ${r.unit}`,
      r.wholesalePrice,
      r.stock,
      r.price,
      r.wholesalePrice,
      r.stock,
    ]),
  ]
}

export const TEMPLATE_HELP: Cell[][] = [
  ['How to use this file'],
  ['1. Change only the Price, Wholesale price and Stock columns.'],
  ['2. Do not change or delete the Item ID column. It tells the app which row is which produce.'],
  ['3. Leave a box empty to keep the old value. An empty box never becomes 0.'],
  ['4. Stock is in the Unit shown (for example kg). Price is for what "Price for" says (1 kg, or 1 pack).'],
  ['   If an order sells stock after you download, that row will ask you to check it instead of overwriting the sale. Download a fresh file each time.'],
  ['5. Save the file, then upload it in Go Grameen → Quick edit → Upload Excel, check the preview and tap Confirm.'],
]

// ── Reading numbers and names ───────────────────────────────────────

/** 440, "440", "₹ 1,200.50", "440.00" → number; anything else → null. */
export function cellNumber(c: Cell): number | null {
  if (typeof c === 'number') return Number.isFinite(c) ? c : null
  if (typeof c !== 'string') return null
  const t = c.replace(/[₹,\s]/g, '').replace(/^rs\.?/i, '')
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}

/** A name for matching: case, spaces and punctuation don't matter. */
export function normName(s: unknown): string {
  return String(s ?? '').toLowerCase().normalize('NFC').replace(/[\s\-_.,()/'"&]+/g, '')
}

const cellText = (c: Cell) => (c === null ? '' : String(c).trim())

// ── Finding the columns ─────────────────────────────────────────────

export type ColumnMap = {
  sheet: string
  /** 0-based row of the column titles. */
  headerRow: number
  name: number
  price: number | null
  wholesale: number | null
  stock: number | null
  /** 'unit' = the sheet's prices are per kg / unit (own sheets); 'pack' = as the app shows them. */
  priceBasis: 'unit' | 'pack'
  /** Our download only: the hidden "original value" columns. */
  base?: { price: number | null; wholesale: number | null; stock: number | null }
}

/** Our download, if this file is one (any sheet with the Item ID column). */
export function findTemplate(sheets: readonly SheetGrid[]): (ColumnMap & { id: number }) | null {
  for (const s of sheets) {
    for (let r = 0; r < Math.min(s.rows.length, 10); r++) {
      const head = s.rows[r].map((c) => normName(c))
      const id = head.indexOf(normName(TEMPLATE_HEADERS.id))
      if (id < 0) continue
      const at = (h: string) => { const i = head.indexOf(normName(h)); return i < 0 ? null : i }
      return {
        sheet: s.name, headerRow: r, id,
        name: at(TEMPLATE_HEADERS.name) ?? id,
        price: at(TEMPLATE_HEADERS.price),
        wholesale: at(TEMPLATE_HEADERS.wholesale),
        stock: at(TEMPLATE_HEADERS.stock),
        priceBasis: 'pack',
        base: { price: at(TEMPLATE_HEADERS.basePrice), wholesale: at(TEMPLATE_HEADERS.baseWholesale), stock: at(TEMPLATE_HEADERS.baseStock) },
      }
    }
  }
  return null
}

/** The row of column titles: the first of the top rows with 2+ text cells and data below. */
export function guessHeaderRow(rows: readonly Cell[][]): number {
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const texts = rows[r].filter((c) => typeof c === 'string' && c.trim() && cellNumber(c) === null).length
    const below = rows.slice(r + 1, r + 4).some((row) => row.some((c) => c !== null))
    if (texts >= 2 && below) return r
  }
  return 0
}

const has = (h: string, ...words: string[]) => words.some((w) => h.includes(w))

/** Best guess of the Name / Price / Wholesale / Stock columns from the titles. */
export function guessColumns(header: readonly Cell[]): Pick<ColumnMap, 'name' | 'price' | 'wholesale' | 'stock'> {
  const h = header.map((c) => cellText(c).toLowerCase())
  const pick = (score: (t: string) => number) => {
    let best: number | null = null
    let bestScore = 0
    h.forEach((t, i) => { const s = t ? score(t) : 0; if (s > bestScore) { bestScore = s; best = i } })
    return best
  }
  const name = pick((t) => (has(t, 'item', 'produce', 'product', 'name', 'పేరు', 'ఉత్పత్తి') && !has(t, 'id', 'category') ? 2 : 0)) ?? 0
  const price = pick((t) => {
    if (!has(t, 'price', 'rate', 'ధర') || has(t, 'wholesale', 'purchase', 'previous', 'latest', 'change', 'vs', 'cost')) return 0
    return has(t, 'approved') ? 5 : has(t, 'selling') ? 4 : has(t, 'suggested') ? 1 : 3
  })
  const wholesale = pick((t) => (has(t, 'wholesale', 'హోల్‌సేల్') && has(t, 'price', 'rate', 'ధర') ? 3 : 0))
  const stock = pick((t) => {
    if (has(t, 'opening', 'minimum', 'target', 'reorder', 'sold', 'purchased', 'wastage', 'increase', 'decrease')) return 0
    return has(t, 'closing') ? 5 : has(t, 'stock', 'స్టాక్') ? 4 : has(t, 'available', 'qty', 'quantity', 'పరిమాణం') ? 2 : 0
  })
  return { name, price, wholesale, stock }
}

/** A layout key, so the same sheet is recognised next time. */
export function formatKey(sheet: SheetGrid, headerRow: number): string {
  return `${normName(sheet.name)}|${(sheet.rows[headerRow] ?? []).map((c) => normName(c)).join('|')}`.slice(0, 2000)
}

// ── Rows ────────────────────────────────────────────────────────────

export type ImportRow = {
  /** 1-based row number in the sheet, for messages. */
  rowNo: number
  name: string
  /** Our template only. */
  id: string | null
  price: number | null
  wholesale: number | null
  stock: number | null
  /** A cell that has something but is not a number. */
  bad: string[]
  /** Other names of the same item (GoDhan sheet: the Telugu name). */
  alt?: string[]
  /** Our download: the values at download time (absent = no hidden columns, an older file). */
  base?: { price?: number | null; wholesale?: number | null; stock?: number | null }
}

/** The data rows under the titles; rows with no name or no value are left out. */
export function readRows(sheet: SheetGrid, map: ColumnMap & { id?: number }): ImportRow[] {
  const out: ImportRow[] = []
  for (let r = map.headerRow + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] ?? []
    const name = cellText(row[map.name] ?? null)
    const id = map.id !== undefined ? cellText(row[map.id] ?? null) || null : null
    if (!name && !id) continue
    const bad: string[] = []
    const num = (col: number | null, label: string) => {
      if (col === null) return null
      const c = row[col] ?? null
      if (c === null || cellText(c) === '' || cellText(c) === '-') return null
      const x = cellNumber(c)
      if (x === null) bad.push(`${label} "${cellText(c)}"`)
      return x
    }
    const item: ImportRow = { rowNo: r + 1, name, id, price: num(map.price, 'Price'), wholesale: num(map.wholesale, 'Wholesale'), stock: num(map.stock, 'Stock'), bad }
    if (map.base) {
      const b: NonNullable<ImportRow['base']> = {}
      for (const k of ['price', 'wholesale', 'stock'] as const) {
        const col = map.base[k]
        if (col !== null) b[k] = cellNumber(row[col] ?? null)
      }
      item.base = b
    }
    if (item.price === null && item.wholesale === null && item.stock === null && !bad.length) continue
    out.push(item)
  }
  return out
}

// ── Matching rows to produce ────────────────────────────────────────

export type Matched = ImportRow & { listingId: string | null; how: 'id' | 'name' | 'remembered' | 'none' | 'skipped' }

/** Our template by Item ID; own sheets by a remembered name, else the same name. */
export function matchRows(rows: readonly ImportRow[], produce: readonly QuickEditRow[], aliases: Record<string, string> = {}): Matched[] {
  const ids = new Set(produce.map((p) => p.id))
  const byName = new Map<string, string[]>()
  for (const p of produce) {
    const k = normName(p.name)
    byName.set(k, [...(byName.get(k) ?? []), p.id])
  }
  return rows.map((r) => {
    if (r.id) return { ...r, listingId: ids.has(r.id) ? r.id : null, how: ids.has(r.id) ? 'id' : 'none' }
    const k = normName(r.name)
    const saved = aliases[k]
    if (saved === 'skip') return { ...r, listingId: null, how: 'skipped' }
    if (saved && ids.has(saved)) return { ...r, listingId: saved, how: 'remembered' }
    for (const n of [r.name, ...(r.alt ?? [])]) {
      const same = byName.get(normName(n))
      if (same?.length === 1) return { ...r, listingId: same[0], how: 'name' }
    }
    return { ...r, listingId: null, how: 'none' }
  })
}

const same = (a: number | null | undefined, b: number | null | undefined) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 1e-6)

/**
 * The changes to send; a produce named twice in the sheet is an error, not a
 * guess. With our download's hidden originals: a value equal to its original
 * is no change (not sent), and a changed one carries the original as
 * `expected`, so a sale since the download is caught, not overwritten.
 */
export function toChanges(rows: readonly Matched[], basis: 'unit' | 'pack', opts: { clearOlder?: (listingId: string) => boolean } = {}): { changes: QuickEditChange[]; duplicates: string[] } {
  const seen = new Map<string, Matched>()
  const duplicates: string[] = []
  for (const r of rows) {
    if (!r.listingId || r.bad.length) continue
    if (seen.has(r.listingId)) { duplicates.push(r.listingId); continue }
    seen.set(r.listingId, r)
  }
  const dup = new Set(duplicates)
  const changes: QuickEditChange[] = []
  for (const r of seen.values()) {
    if (dup.has(r.listingId as string)) continue
    const c: QuickEditChange = { id: r.listingId as string, priceBasis: basis }
    const expected: NonNullable<QuickEditChange['expected']> = {}
    const field = (value: number | null, key: 'price' | 'wholesalePrice' | 'stock', baseKey: 'price' | 'wholesale' | 'stock') => {
      if (value === null) return
      if (r.base && baseKey in r.base) {
        if (same(value, r.base[baseKey])) return // untouched since download
        expected[key] = r.base[baseKey] ?? null
      }
      c[key] = value
    }
    field(r.price, 'price', 'price')
    field(r.wholesale, 'wholesalePrice', 'wholesale')
    field(r.stock, 'stock', 'stock')
    if (Object.keys(expected).length) c.expected = expected
    if (c.stock !== undefined && opts.clearOlder?.(c.id)) c.clearOlder = true
    if (c.price === undefined && c.wholesalePrice === undefined && c.stock === undefined) continue
    changes.push(c)
  }
  return { changes, duplicates: [...dup] }
}

// ── GoDhan's inventory workbook (client card part 3, 2026-12-10) ─────
//
// One aggregator keeps a Google Sheet ("GODHAN | INVENTORY MANAGEMENT
// SYSTEM"). Price = "Selling Price Update" → "Approved Selling Price";
// stock = "Stock Summary" → "Closing Stock"; names from both, Telugu names
// from "Item Master". Columns are found by their titles (the client keeps
// tab and column names the same), so moving a column does not break it.

export const GODHAN = {
  priceSheet: 'Selling Price Update',
  stockSheet: 'Stock Summary',
  masterSheet: 'Item Master',
  priceName: 'Item Name',
  price: 'Approved Selling Price',
  stockName: 'Item',
  stock: 'Closing Stock',
  teluguName: 'Telugu Item Name',
  active: 'Active?',
} as const

/** The header row (top 15) holding all these titles, and each title's column. */
function findHeader(rows: readonly Cell[][], titles: readonly string[]): { row: number; cols: number[] } | null {
  // Exact titles first, so a banner like "ITEM MASTER" is never taken for "Item";
  // then titles that start with the name ("Approved Selling Price (₹) - MANUAL").
  for (const loose of [false, true]) {
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const head = rows[r].map((c) => cellText(c).toLowerCase())
      const cols = titles.map((t) => {
        const want = t.toLowerCase()
        const exact = head.findIndex((h) => h === want)
        return exact >= 0 || !loose ? exact : head.findIndex((h) => h.startsWith(want))
      })
      if (cols.every((c) => c >= 0)) return { row: r, cols }
    }
  }
  return null
}

/** A formula error shown as text (#N/A, #REF!, #ERROR! …), not a name. */
const isSheetError = (s: string) => /^#[A-Z/0!?]+[!?]?$/i.test(s.trim())

export type GodhanRead = { ok: true; rows: ImportRow[] } | { ok: false; error: { en: string; te: string } }

/** GoDhan's workbook → one row per item with Approved Selling Price + Closing Stock. */
export function readGodhanWorkbook(sheets: readonly SheetGrid[]): GodhanRead {
  const sheetOf = (name: string) => sheets.find((s) => normName(s.name) === normName(name))
  const missing = (what: string) => ({ ok: false as const, error: {
    en: `This is not the GoDhan sheet: ${what} not found. Keep the tab and column names the same, or use Upload Excel.`,
    te: `ఇది GoDhan షీట్ కాదు: ${what} కనబడలేదు. ట్యాబ్, కాలమ్ పేర్లు మార్చకండి, లేదా ఎక్సెల్ అప్‌లోడ్ వాడండి.`,
  } })
  const ps = sheetOf(GODHAN.priceSheet)
  const ss = sheetOf(GODHAN.stockSheet)
  if (!ps) return missing(`the "${GODHAN.priceSheet}" tab`)
  if (!ss) return missing(`the "${GODHAN.stockSheet}" tab`)
  const ph = findHeader(ps.rows, [GODHAN.priceName, GODHAN.price])
  if (!ph) return missing(`"${GODHAN.priceName}" / "${GODHAN.price}" in ${GODHAN.priceSheet}`)
  const sh = findHeader(ss.rows, [GODHAN.stockName, GODHAN.stock])
  if (!sh) return missing(`"${GODHAN.stockName}" / "${GODHAN.stock}" in ${GODHAN.stockSheet}`)

  // Telugu names and inactive items from Item Master (optional).
  const telugu = new Map<string, string>()
  const inactive = new Set<string>()
  const ms = sheetOf(GODHAN.masterSheet)
  const mh = ms ? findHeader(ms.rows, [GODHAN.stockName]) : null
  if (ms && mh) {
    const head = ms.rows[mh.row].map((c) => cellText(c).toLowerCase())
    const te = head.indexOf(GODHAN.teluguName.toLowerCase())
    const act = head.indexOf(GODHAN.active.toLowerCase())
    for (const row of ms.rows.slice(mh.row + 1)) {
      const name = cellText(row[mh.cols[0]] ?? null)
      if (!name) continue
      if (te >= 0 && cellText(row[te] ?? null)) telugu.set(normName(name), cellText(row[te] ?? null))
      if (act >= 0 && cellText(row[act] ?? null).toLowerCase() === 'no') inactive.add(normName(name))
    }
  }

  const items = new Map<string, ImportRow>()
  const take = (sheet: SheetGrid, header: { row: number; cols: number[] }, field: 'price' | 'stock', label: string) => {
    for (let r = header.row + 1; r < sheet.rows.length; r++) {
      const row = sheet.rows[r] ?? []
      const name = cellText(row[header.cols[0]] ?? null)
      if (!name || isSheetError(name) || inactive.has(normName(name))) continue
      const k = normName(name)
      const item = items.get(k) ?? { rowNo: r + 1, name, id: null, price: null, wholesale: null, stock: null, bad: [], alt: telugu.has(k) ? [telugu.get(k) as string] : [] }
      const c = row[header.cols[1]] ?? null
      if (c !== null && cellText(c) !== '' && cellText(c) !== '-') {
        const x = cellNumber(c)
        if (x === null) item.bad.push(`${label} "${cellText(c)}"`)
        else item[field] = x
      }
      items.set(k, item)
    }
  }
  take(ps, ph, 'price', 'Approved Selling Price')
  take(ss, sh, 'stock', 'Closing Stock')
  return { ok: true, rows: [...items.values()].filter((r) => r.price !== null || r.stock !== null || r.bad.length) }
}
