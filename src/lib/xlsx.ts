import { deflateRawSync, inflateRawSync } from 'zlib'
import { colIndex, colLetters } from '@/lib/xlsxLetters'

/* A small .xlsx reader / writer with no dependency (server only).
 *
 * Why not a library: exceljs pulls in 8 audit warnings (unzipper Zip Slip,
 * archiver …) and SheetJS is not on the npm registry. An .xlsx file is a zip
 * of XML parts; we need only cell VALUES (Excel and Google Sheets both store
 * the last computed value of a formula), so a reader is short.
 *
 * Reader: every sheet → a grid of string | number | null. Formulas give their
 * cached value; styles, merged cells and charts are ignored.
 * Writer: one or more plain sheets, a bold header row, column widths.
 * Limits guard against zip bombs and huge files. */

export type Cell = string | number | null
export type Sheet = { name: string; rows: Cell[][] }

export const XLSX_LIMITS = {
  maxFileBytes: 4 * 1024 * 1024,
  maxEntries: 500,
  maxPartBytes: 40 * 1024 * 1024,
  maxTotalBytes: 120 * 1024 * 1024,
  maxRows: 3000,
  maxCols: 60,
}

export class XlsxError extends Error {}

// ── zip ─────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c >>> 0
  }
  return t
})()

export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** The parts of a zip, by name (only the ones `want` accepts are inflated). */
export function readZip(buf: Buffer, want: (name: string) => boolean = () => true): Map<string, Buffer> {
  if (buf.length > XLSX_LIMITS.maxFileBytes) throw new XlsxError('File is too big.')
  // End of central directory: the last "PK\x05\x06" within the final 64 KB.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new XlsxError('Not an Excel (.xlsx) file.')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  if (count > XLSX_LIMITS.maxEntries) throw new XlsxError('Not an Excel (.xlsx) file.')
  const out = new Map<string, Buffer>()
  let total = 0
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new XlsxError('The file is damaged.')
    const method = buf.readUInt16LE(p + 10)
    const csize = buf.readUInt32LE(p + 20)
    const usize = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    p += 46 + nameLen + extraLen + commentLen
    if (!want(name)) continue
    if (usize > XLSX_LIMITS.maxPartBytes || (total += usize) > XLSX_LIMITS.maxTotalBytes) throw new XlsxError('The file is too big.')
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new XlsxError('The file is damaged.')
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const data = buf.subarray(start, start + csize)
    if (method === 0) out.set(name, Buffer.from(data))
    else if (method === 8) out.set(name, inflateRawSync(data, { maxOutputLength: XLSX_LIMITS.maxPartBytes }))
    else throw new XlsxError('This Excel file uses a format we cannot read. Save it again as .xlsx.')
  }
  return out
}

/** A zip of the given parts (deflated). */
export function writeZip(files: Array<{ name: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8')
    const comp = deflateRawSync(f.data)
    const crc = crc32(f.data)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8)
    head.writeUInt32LE(0, 10); head.writeUInt32LE(crc, 14); head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(f.data.length, 22)
    head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28)
    const cen = Buffer.alloc(46)
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10)
    cen.writeUInt32LE(0, 12); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(f.data.length, 24)
    cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42)
    locals.push(head, name, comp)
    centrals.push(cen, name)
    offset += head.length + name.length + comp.length
  }
  const cdir = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cdir.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cdir, end])
}

// ── xml helpers ─────────────────────────────────────────────────────

const unescapeXml = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

export const escapeXml = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Control characters are not allowed in XML 1.0.
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)
  return m ? unescapeXml(m[1]) : null
}

/** All the text of a shared string / inline string (rich text = many <t>). */
const textOf = (xml: string) => {
  // Phonetic runs (<rPh>) repeat the text for East-Asian readings; drop them.
  const body = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')
  let out = ''
  for (const m of body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)) out += m[1] ? unescapeXml(m[1]) : ''
  return out
}

export { colIndex, colLetters }

// ── reader ──────────────────────────────────────────────────────────

const resolvePath = (base: string, target: string) => {
  if (target.startsWith('/')) return target.slice(1)
  const parts = base.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  return parts.join('/')
}

function parseSheet(xml: string, shared: string[]): Cell[][] {
  const rows: Cell[][] = []
  let nextRow = 0
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = attr(rm[1], 'r')
    const ri = r ? Number(r) - 1 : nextRow
    nextRow = ri + 1
    if (ri >= XLSX_LIMITS.maxRows) break
    const row: Cell[] = []
    let nextCol = 0
    for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(cm[1], 'r')
      const ci = ref ? colIndex(ref.replace(/\d+/g, '')) : nextCol
      nextCol = ci + 1
      if (ci >= XLSX_LIMITS.maxCols) continue
      const type = attr(cm[1], 't') ?? 'n'
      const inner = cm[2] ?? ''
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1]
      let value: Cell = null
      if (type === 's') value = v != null ? shared[Number(v)] ?? null : null
      else if (type === 'inlineStr') value = textOf(inner)
      else if (type === 'str' || type === 'e') value = v != null ? unescapeXml(v) : null
      else if (type === 'b') value = v != null ? (v === '1' ? 'TRUE' : 'FALSE') : null
      else if (v != null) { const x = Number(v); value = Number.isFinite(x) ? x : unescapeXml(v) }
      if (value === '') value = null
      row[ci] = value
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null
    rows[ri] = row
  }
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = []
  // Google Sheets / templates often carry 1000s of empty formatted rows.
  while (rows.length && rows[rows.length - 1].every((c) => c === null)) rows.pop()
  return rows
}

/** Every sheet of an .xlsx file, in workbook order. */
export function readXlsx(buf: Buffer): Sheet[] {
  const parts = readZip(buf, (n) => n.endsWith('.xml') || n.endsWith('.rels'))
  const wb = parts.get('xl/workbook.xml')?.toString('utf8')
  if (!wb) throw new XlsxError('Not an Excel (.xlsx) file.')
  const rels = new Map<string, string>()
  for (const m of (parts.get('xl/_rels/workbook.xml.rels')?.toString('utf8') ?? '').matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id')
    const target = attr(m[0], 'Target')
    if (id && target) rels.set(id, resolvePath('xl/workbook.xml', target))
  }
  const shared: string[] = []
  const ssXml = parts.get('xl/sharedStrings.xml')?.toString('utf8')
  if (ssXml) for (const m of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)) shared.push(m[1] ? textOf(m[1]) : '')

  const sheets: Sheet[] = []
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name') ?? `Sheet${sheets.length + 1}`
    const rid = attr(m[0], 'r:id') ?? /\br:id="([^"]*)"|\bid="([^"]*)"/.exec(m[0])?.slice(1).find(Boolean) ?? null
    const path = rid ? rels.get(rid) : undefined
    const xml = path ? parts.get(path)?.toString('utf8') : undefined
    if (!xml) continue // a chart sheet or a missing part
    sheets.push({ name, rows: parseSheet(xml, shared) })
  }
  if (!sheets.length) throw new XlsxError('The Excel file has no sheets.')
  return sheets
}

// ── writer ──────────────────────────────────────────────────────────

export type SheetOut = { name: string; rows: Cell[][]; widths?: number[]; hidden?: number[] }

/** A plain .xlsx: row 1 of each sheet bold and frozen. */
export function writeXlsx(sheets: SheetOut[]): Buffer {
  const enc = (s: string) => Buffer.from(s, 'utf8')
  const sheetXml = (s: SheetOut) => {
    const hidden = new Set(s.hidden ?? [])
    const nCols = Math.max(s.widths?.length ?? 0, ...(s.hidden ?? []).map((i) => i + 1))
    const colXml = Array.from({ length: nCols }, (_, i) => {
      const w = s.widths?.[i]
      if (w === undefined && !hidden.has(i)) return ''
      return `<col min="${i + 1}" max="${i + 1}" width="${w ?? 10}"${w !== undefined ? ' customWidth="1"' : ''}${hidden.has(i) ? ' hidden="1"' : ''}/>`
    }).join('')
    const cols = colXml ? `<cols>${colXml}</cols>` : ''
    const rows = s.rows.map((row, ri) => {
      const cells = row.map((v, ci) => {
        if (v === null || v === undefined || v === '') return ''
        const ref = `${colLetters(ci)}${ri + 1}`
        const style = ri === 0 ? ' s="1"' : ''
        return typeof v === 'number' && Number.isFinite(v)
          ? `<c r="${ref}"${style}><v>${v}</v></c>`
          : `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(v))}</t></is></c>`
      }).join('')
      return `<row r="${ri + 1}">${cells}</row>`
    }).join('')
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      + `${cols}<sheetData>${rows}</sheetData></worksheet>`
  }
  const safeName = (n: string) => escapeXml(n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet')
  const files = [
    { name: '[Content_Types].xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>') },
    { name: '_rels/.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '</Relationships>') },
    { name: 'xl/workbook.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + sheets.map((s, i) => `<sheet name="${safeName(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
      + '</sheets></workbook>') },
    { name: 'xl/_rels/workbook.xml.rels', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
      + '</Relationships>') },
    { name: 'xl/styles.xml', data: enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
      + '</styleSheet>') },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc(sheetXml(s)) })),
  ]
  return writeZip(files)
}
