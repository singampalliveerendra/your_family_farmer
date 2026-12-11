import { NextResponse, type NextRequest } from 'next/server'
import { readXlsx, writeXlsx, XlsxError, XLSX_LIMITS } from '@/lib/xlsx'
import { TEMPLATE_HELP, TEMPLATE_HIDDEN_COLS, TEMPLATE_SHEET, templateRows } from '@/lib/excelImport'
import type { QuickEditRow } from '@/lib/quickEdit'
import { reqLang, tr } from '@/lib/serverLang'

/* The Excel half of the quick edit, shared by the seller and moderator routes
 * (they check who may see whose produce first). */

/** Our download: the seller's produce with price + stock, and a help sheet. */
export function templateResponse(rows: QuickEditRow[]): NextResponse {
  const file = writeXlsx([
    { name: TEMPLATE_SHEET, rows: templateRows(rows), widths: [38, 26, 8, 18, 11, 22, 18, 10], hidden: TEMPLATE_HIDDEN_COLS },
    { name: 'How to use', rows: TEMPLATE_HELP, widths: [110] },
  ])
  const day = new Date().toISOString().slice(0, 10)
  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="go-grameen-items-${day}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}

/** An uploaded .xlsx → its sheets as plain grids (the browser does the matching). */
export async function parseUploadResponse(req: NextRequest): Promise<NextResponse> {
  const lang = reqLang(req)
  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!file || typeof file === 'string') {
    return NextResponse.json({ error: tr(lang, 'Choose an Excel file.', 'ఎక్సెల్ ఫైల్ ఎంచుకోండి.') }, { status: 400 })
  }
  if (file.size > XLSX_LIMITS.maxFileBytes) {
    return NextResponse.json({ error: tr(lang, 'The file is too big (max 4 MB).', 'ఫైల్ చాలా పెద్దది (గరిష్టం 4 MB).') }, { status: 413 })
  }
  try {
    const sheets = readXlsx(Buffer.from(await file.arrayBuffer()))
    return NextResponse.json({ sheets })
  } catch (e) {
    if (!(e instanceof XlsxError)) console.error('[YFF quick-edit excel] parse failed:', (e as Error).message)
    return NextResponse.json({
      error: tr(lang,
        'Could not read this file. Save it as Excel (.xlsx) and try again. From Google Sheets: File → Download → Microsoft Excel (.xlsx).',
        'ఈ ఫైల్ చదవలేకపోయాం. దీన్ని Excel (.xlsx) గా సేవ్ చేసి మళ్లీ ప్రయత్నించండి. Google Sheets నుండి: File → Download → Microsoft Excel (.xlsx).'),
    }, { status: 400 })
  }
}
