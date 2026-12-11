import { describe, it, expect } from 'vitest'
import { cellNumber, findTemplate, formatKey, guessColumns, guessHeaderRow, matchRows, readGodhanWorkbook, readRows, templateRows, toChanges, type SheetGrid } from '@/lib/excelImport'
import type { QuickEditRow } from '@/lib/quickEdit'

// Excel upload (2026-12-10, part 2): reading our download and a seller's own sheet.

const produce: QuickEditRow[] = [
  { id: 'p-tomato', name: 'Tomato', unit: 'kg', status: 'available', saleMode: 'retail', packLabel: null, price: 40, wholesalePackLabel: null, wholesalePrice: null, stock: 10, harvestId: null, olderStock: 0, olderCount: 0 },
  { id: 'p-bellam', name: 'Thati Bellam', unit: 'kg', status: 'available', saleMode: 'retail', packLabel: '500 g', price: 220, wholesalePackLabel: null, wholesalePrice: null, stock: 4, harvestId: 'h1', olderStock: 0, olderCount: 0 },
]

describe('our template', () => {
  // USE: what we download must be recognised on upload, matched by Item ID only.
  it('round-trips through findTemplate + readRows + matchRows', () => {
    const rows = templateRows(produce)
    rows[1][4] = 45 // Tomato price
    rows[2][7] = 3.5 // Bellam stock
    rows[1][1] = 'Tamato (typo)' // a renamed row must still match by ID
    const sheet: SheetGrid = { name: 'Go Grameen', rows }
    const map = findTemplate([{ name: 'How to use', rows: [['x']] }, sheet])!
    expect(map.sheet).toBe('Go Grameen')
    const m = matchRows(readRows(sheet, map), produce)
    expect(m.map((r) => [r.listingId, r.how])).toEqual([['p-tomato', 'id'], ['p-bellam', 'id']])
    const { changes } = toChanges(m, map.priceBasis)
    // Untouched cells (Tomato's stock 10) are no change; changed ones carry the original.
    expect(changes[0]).toEqual({ id: 'p-tomato', price: 45, priceBasis: 'pack', expected: { price: 40 } })
    expect(changes[1]).toEqual({ id: 'p-bellam', stock: 3.5, priceBasis: 'pack', expected: { stock: 4 } })
  })

  // USE: a deleted produce's Item ID is skipped, never guessed by name.
  it('an unknown Item ID is not matched', () => {
    const rows = templateRows(produce)
    rows[1][0] = 'gone-id'
    const sheet = { name: 'Go Grameen', rows }
    const m = matchRows(readRows(sheet, findTemplate([sheet])!), produce)
    expect(m[0]).toMatchObject({ listingId: null, how: 'none' })
  })
})

describe('own sheet (GoDhan-like layout)', () => {
  const header = ['Item Name', 'Unit', 'Previous Purchase Price (₹)', 'Latest Purchase Price (₹)', 'Suggested Selling Price (₹)', 'Approved Selling Price (₹) - MANUAL', 'Suggested vs Approved (₹)', 'New Qty Sold']
  const sheet: SheetGrid = {
    name: 'Selling Price Update',
    rows: [['GODHAN | SELLING PRICE UPDATE'], ['notes'], [], [], header,
      ['Thati Bellam', 'kg', 360, 360, 421, 440, '+19.00', 0],
      ['tomato', 'kg', 20, 22, 30, '₹ 35', null, 0],
      ['Nati Kodi Guddu', 'nos', 8, 8, 10, 12, null, 0],
      ['Empty row', 'kg', null, null, null, null, null, null]],
  }

  // USE: the sheet's titles sit below a banner; the header row must be found.
  it('finds the header row and the approved price column', () => {
    expect(guessHeaderRow(sheet.rows)).toBe(4)
    expect(guessColumns(header)).toEqual({ name: 0, price: 5, wholesale: null, stock: null })
    expect(guessColumns(['Item', 'Category', 'Unit', 'Opening Stock', 'Purchased', 'Sold', 'Closing Stock', 'Minimum Stock']).stock).toBe(6)
  })

  // USE: names match case/space-blind; remembered picks and skips win.
  it('matches by name, remembered alias and skip', () => {
    const map = { sheet: sheet.name, headerRow: 4, ...guessColumns(header), priceBasis: 'unit' as const }
    const rows = readRows(sheet, map)
    expect(rows.map((r) => r.name)).toEqual(['Thati Bellam', 'tomato', 'Nati Kodi Guddu'])
    const m = matchRows(rows, produce, { natikodiguddu: 'skip' })
    expect(m.map((r) => r.how)).toEqual(['name', 'name', 'skipped'])
    expect(m[1].price).toBe(35)
    const { changes } = toChanges(m, 'unit')
    expect(changes).toEqual([
      { id: 'p-bellam', price: 440, priceBasis: 'unit' },
      { id: 'p-tomato', price: 35, priceBasis: 'unit' },
    ])
  })

  // USE: the same layout is recognised next upload (remembered columns).
  it('formatKey is stable for the same layout', () => {
    expect(formatKey(sheet, 4)).toBe(formatKey({ ...sheet, rows: [...sheet.rows, ['New item', 'kg', 1, 1, 1, 1, null, 0]] }, 4))
  })

  // USE: a produce listed twice must not silently take the last row.
  it('flags a produce named twice', () => {
    const rows = readRows({ name: 's', rows: [['Item', 'Price'], ['Tomato', 40], ['TOMATO', 41]] }, { sheet: 's', headerRow: 0, name: 0, price: 1, wholesale: null, stock: null, priceBasis: 'unit' })
    const { changes, duplicates } = toChanges(matchRows(rows, produce), 'unit')
    expect(changes).toEqual([])
    expect(duplicates).toEqual(['p-tomato'])
  })
})

describe('cellNumber', () => {
  // USE: prices typed as text ("₹ 1,200") still read; words never become numbers.
  it('reads numbers written many ways', () => {
    expect(cellNumber(440)).toBe(440)
    expect(cellNumber('₹ 1,200.50')).toBe(1200.5)
    expect(cellNumber('Rs.45')).toBe(45)
    expect(cellNumber('+19.00')).toBe(null)
    expect(cellNumber('OK')).toBe(null)
    expect(cellNumber(null)).toBe(null)
  })
})

describe('GoDhan workbook (part 3)', () => {
  // A cut-down copy of the layout: banner rows, then titles, like the real sheet.
  const workbook = (): SheetGrid[] => [
    { name: 'Item Master', rows: [['ITEM MASTER'], ['notes'], [], ['Item', 'Category', 'Base Unit', 'Active?', 'Telugu Item Name'],
      ['Thati Bellam', 'Sweeteners', 'kg', 'Yes', 'తాటి బెల్లం'],
      ['Old Item', 'Grains', 'kg', 'No', null],
      ['tomato', 'Veg', 'kg', 'Yes', 'టమాటా']] },
    { name: 'Selling Price Update', rows: [['GODHAN | SELLING PRICE UPDATE'], [], [], [],
      ['Item Name', 'Unit', 'Suggested Selling Price (₹)', 'Approved Selling Price (₹) - MANUAL'],
      ['Thati Bellam', 'kg', 421, 440], ['Old Item', 'kg', 10, 12], ['tomato', 'kg', 30, null]] },
    { name: 'Stock Summary', rows: [['LIVE STOCK SUMMARY'], [], [],
      ['Item', 'Category', 'Unit', 'Opening Stock', 'Closing Stock', 'Minimum Stock'],
      ['Thati Bellam', 'Sweeteners', 'kg', 0, 6.5, 0], ['tomato', 'Veg', 'kg', 0, 12, 0], ['#ERROR!', null, null, null, '#ERROR!', null], ['Old Item', 'Grains', 'kg', 0, 3, 0]] },
  ]

  // USE: one upload = price from one tab + stock from another, inactive items left out.
  it('joins Approved Selling Price and Closing Stock by item', () => {
    const r = readGodhanWorkbook(workbook())
    if (!r.ok) throw new Error(r.error.en)
    expect(r.rows.map((x) => [x.name, x.price, x.stock, x.alt])).toEqual([
      ['Thati Bellam', 440, 6.5, ['తాటి బెల్లం']],
      ['tomato', null, 12, ['టమాటా']],
    ])
  })

  // USE: an app produce named in Telugu still matches through Item Master.
  it('matches a Telugu-named produce', () => {
    const r = readGodhanWorkbook(workbook())
    if (!r.ok) throw new Error(r.error.en)
    const telugu: QuickEditRow[] = [{ ...produce[1], id: 'p-te', name: 'తాటి బెల్లం' }]
    expect(matchRows(r.rows, telugu)[0]).toMatchObject({ listingId: 'p-te', how: 'name' })
  })

  // USE: a renamed tab / column gives a clear message, not a silent empty upload.
  it('says what is missing', () => {
    const wb = workbook()
    wb[2].rows[3][4] = 'Stock Left'
    const r = readGodhanWorkbook(wb)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.en).toContain('Closing Stock')
    expect(readGodhanWorkbook(workbook().slice(0, 2)).ok).toBe(false)
  })
})

// Audit fixes (2026-12-11): our download carries hidden originals.
describe('template originals', () => {
  // USE: an older download (no hidden columns) still sends every value, as before.
  it('a file without the original columns sends values without expected', () => {
    const rows = templateRows(produce).map((r) => r.slice(0, 8))
    rows[1][4] = 45
    const sheet = { name: 'Go Grameen', rows }
    const { changes } = toChanges(matchRows(readRows(sheet, findTemplate([sheet])!), produce), 'pack')
    expect(changes[0]).toEqual({ id: 'p-tomato', price: 45, stock: 10, priceBasis: 'pack' })
  })

  // USE: a file with nothing typed sends nothing.
  it('an untouched download has no changes', () => {
    const sheet = { name: 'Go Grameen', rows: templateRows(produce) }
    expect(toChanges(matchRows(readRows(sheet, findTemplate([sheet])!), produce), 'pack').changes).toEqual([])
  })

  // USE: the clearOlder option is passed per produce.
  it('clearOlder is set only where asked and stock is sent', () => {
    const rows = templateRows(produce)
    rows[1][7] = 8
    rows[2][7] = 2
    const sheet = { name: 'Go Grameen', rows }
    const { changes } = toChanges(matchRows(readRows(sheet, findTemplate([sheet])!), produce), 'pack', { clearOlder: (id) => id === 'p-bellam' })
    expect(changes.map((c) => [c.id, !!c.clearOlder])).toEqual([['p-tomato', false], ['p-bellam', true]])
  })
})
