import { NextRequest, NextResponse } from 'next/server'
import { farmerInModeratorZone, svc, UUID_RE } from '@/lib/sellerAuth'
import { isModeratorRequest } from '@/lib/moderator-session'
import { loadQuickEditRows } from '@/lib/quickEditServer'
import { parseUploadResponse, templateResponse } from '@/lib/quickEditExcel'
import { reqLang, tr } from '@/lib/serverLang'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Moderator parity with /api/farmer/quick-edit/excel: GET ?farmerId= (a farmer
// in the zone) downloads their produce; POST reads an uploaded file.

export async function GET(req: NextRequest) {
  if (!isModeratorRequest(req)) return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  const farmerId = req.nextUrl.searchParams.get('farmerId') ?? ''
  const supabase = svc()
  if (!UUID_RE.test(farmerId) || !(await farmerInModeratorZone(supabase, req, farmerId))) {
    return NextResponse.json({ error: tr(reqLang(req), 'Farmer not found in your region.', 'మీ ప్రాంతంలో ఈ రైతు కనబడలేదు.') }, { status: 403 })
  }
  return templateResponse(await loadQuickEditRows(supabase, farmerId))
}

export async function POST(req: NextRequest) {
  if (!isModeratorRequest(req)) return NextResponse.json({ error: 'Moderator login required.' }, { status: 401 })
  return parseUploadResponse(req)
}
