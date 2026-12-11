import { describe, it, expect } from 'vitest'
import { deflateRawSync } from 'zlib'
import { colIndex, colLetters, crc32, readXlsx, readZip, writeXlsx, writeZip, XlsxError } from '@/lib/xlsx'

// The dependency-free .xlsx reader/writer behind the Excel upload (2026-12-10).

describe('xlsx', () => {
  // USE: what we write must read back exactly, Telugu and XML characters included.
  it('round-trips text, numbers and blanks', () => {
    const rows = [['Item ID', 'Produce', 'Price (₹)'], ['a1', 'తాటి బెల్లం & <b> "x"', 12.5], ['a2', null, 0]]
    const back = readXlsx(writeXlsx([{ name: 'Go Grameen', rows }, { name: 'How to use', rows: [['Step'], ['1']] }]))
    expect(back.map((s) => s.name)).toEqual(['Go Grameen', 'How to use'])
    expect(back[0].rows).toEqual([['Item ID', 'Produce', 'Price (₹)'], ['a1', 'తాటి బెల్లం & <b> "x"', 12.5], ['a2', null, 0]])
  })

  // USE: Excel / Google Sheets files use shared strings and cached formula values.
  it('reads shared strings, formula results and sparse cells', () => {
    const files = [
      { name: 'xl/workbook.xml', data: Buffer.from('<workbook xmlns:r="r"><sheets><sheet name="Stock Summary" sheetId="1" r:id="rId1"/></sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>') },
      { name: 'xl/sharedStrings.xml', data: Buffer.from('<sst><si><t>Item</t></si><si><r><t>Closing </t></r><r><t>Stock</t></r></si><si><t>Thati Bellam</t></si></sst>') },
      { name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<worksheet><sheetData>'
        + '<row r="4"><c r="A4" t="s"><v>0</v></c><c r="J4" t="s"><v>1</v></c></row>'
        + '<row r="5"><c r="A5" t="s"><v>2</v></c><c r="J5"><f>D5+E5</f><v>6.5</v></c><c r="K5" t="str"><f>X</f><v>OK</v></c></row>'
        + '<row r="6"/><row r="900"><c r="A900" s="3"/></row></sheetData></worksheet>') },
    ]
    const [s] = readXlsx(writeZip(files))
    expect(s.name).toBe('Stock Summary')
    expect(s.rows).toHaveLength(5)
    expect(s.rows[3][0]).toBe('Item')
    expect(s.rows[3][9]).toBe('Closing Stock')
    expect(s.rows[4][9]).toBe(6.5)
    expect(s.rows[4][10]).toBe('OK')
  })

  // USE: a renamed PDF / photo must give a clear message, not a crash.
  it('refuses a file that is not xlsx', () => {
    expect(() => readXlsx(Buffer.from('hello, not a zip'))).toThrow(XlsxError)
  })

  // USE: a tiny upload that inflates to gigabytes must not take the server down.
  it('refuses a zip bomb', () => {
    const huge = Buffer.alloc(50 * 1024 * 1024)
    const comp = deflateRawSync(huge)
    const zip = writeZip([{ name: 'a.xml', data: Buffer.from('x') }])
    // Same structure, but claims a huge part: patch the sizes in the central directory.
    const cd = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    zip.writeUInt32LE(huge.length, cd + 24)
    expect(() => readZip(zip)).toThrow(XlsxError)
    expect(comp.length).toBeLessThan(1024 * 1024)
  })

  it('column letters', () => {
    expect(colIndex('A')).toBe(0)
    expect(colIndex('AB')).toBe(27)
    expect(colLetters(27)).toBe('AB')
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926)
  })
})

// USE: hidden columns are written hidden and still read back (2026-12-11).
describe('hidden columns', () => {
  it('writes hidden="1" and keeps the values', () => {
    const buf = writeXlsx([{ name: 'S', rows: [['a', 'b', 'c'], [1, 2, 3]], widths: [10], hidden: [2] }])
    const xml = readZip(buf).get('xl/worksheets/sheet1.xml')!.toString('utf8')
    expect(xml).toContain('<col min="3" max="3" width="10" hidden="1"/>')
    expect(readXlsx(buf)[0].rows[1]).toEqual([1, 2, 3])
  })
})
