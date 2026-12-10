import { describe, it, expect } from 'vitest'
import { cellNumber, findTemplate, formatKey, guessColumns, guessHeaderRow, matchRows, readRows, templateRows, toChanges, type SheetGrid } from '@/lib/excelImport'
import type { QuickEditRow } from '@/lib/quickEdit'

// Excel upload (2026-12-10, part 2): reading our download and a seller's own sheet.

const produce: QuickEditRow[] = [
  { id: 'p-tomato', name: 'Tomato', unit: 'kg', status: 'available', saleMode: 'retail', packLabel: null, price: 40, wholesalePackLabel: null, wholesalePrice: null, stock: 10, harvestId: null },
  { id: 'p-bellam', name: 'Thati Bellam', unit: 'kg', status: 'available', saleMode: 'retail', packLabel: '500 g', price: 220, wholesalePackLabel: null, wholesalePrice: null, stock: 4, harvestId: 'h1' },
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
    expect(changes[0]).toMatchObject({ id: 'p-tomato', price: 45, stock: 10, priceBasis: 'pack' })
    expect(changes[1]).toMatchObject({ id: 'p-bellam', stock: 3.5 })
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
