import { NextRequest, NextResponse } from 'next/server'
import { requireSeller, svc } from '@/lib/sellerAuth'
import { loadQuickEditRows } from '@/lib/quickEditServer'
import { parseUploadResponse, templateResponse } from '@/lib/quickEditExcel'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Excel for the quick edit (2026-12-10): GET = download my produce as .xlsx,
// POST (form field "file") = read an uploaded .xlsx into sheets. Nothing is
// saved here: the upload screen sends the matched rows to /api/farmer/quick-edit.

export async function GET(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  return templateResponse(await loadQuickEditRows(supabase, me.id))
}

export async function POST(req: NextRequest) {
  const me = await requireSeller(req)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  return parseUploadResponse(req)
}
