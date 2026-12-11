import { NextRequest, NextResponse } from 'next/server'
import { requireSeller, svc } from '@/lib/sellerAuth'
import { applyQuickEdit, loadImportMapping, loadQuickEditRows, loadSheetPreset, parseQuickEditChanges, parseQuickEditOptions, saveImportMapping, TOO_MANY_ROWS, tooManyChanges } from '@/lib/quickEditServer'
import { reqLang, tr } from '@/lib/serverLang'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Quick edit (2026-12-10): the logged-in seller's produce with price + stock
// (GET), and many changes saved at once (POST). Rules: src/lib/quickEdit.ts.

export async function GET(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  try {
    const [rows, importMapping, sheetPreset] = await Promise.all([loadQuickEditRows(supabase, me.id), loadImportMapping(supabase, me.id), loadSheetPreset(supabase, me.id)])
    return NextResponse.json({ rows, importMapping, sheetPreset })
  } catch (e) {
    console.error('[YFF farmer/quick-edit GET] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not load your produce.', 'మీ ఉత్పత్తులు లోడ్ కాలేదు.') }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const changes = parseQuickEditChanges(body)
  const { dryRun, importMapping } = parseQuickEditOptions(body)
  if (!changes) {
    const msg = tooManyChanges(body) ? TOO_MANY_ROWS : { en: 'Nothing to save.', te: 'సేవ్ చేయడానికి ఏమీ లేదు.' }
    return NextResponse.json({ error: tr(reqLang(req), msg.en, msg.te) }, { status: 400 })
  }
  try {
    const results = await applyQuickEdit(supabase, me.id, changes, dryRun)
    // The Excel upload's matching is remembered once the save is done.
    if (!dryRun && importMapping) await saveImportMapping(supabase, me.id, importMapping)
    return NextResponse.json({ results })
  } catch (e) {
    console.error('[YFF farmer/quick-edit POST] failed:', (e as Error).message)
    return NextResponse.json({ error: tr(reqLang(req), 'Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.') }, { status: 500 })
  }
}
