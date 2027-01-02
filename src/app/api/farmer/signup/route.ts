import { NextRequest, NextResponse } from 'next/server'
import { requireSeller, svc } from '@/lib/sellerAuth'
import { reqLang, tr } from '@/lib/serverLang'
import { dropMissingColumns } from '@/lib/missingColumn'
import { ownPhotoCheck } from '@/lib/sellerWriteRules'
import { touchesFarmerText, translateFarmerAfterSave } from '@/lib/translateAfterSave'
import { answersFromRow, cleanAnswers, isAccountStep, moreColumns, moreError, SIGNUP_COLUMNS, signupColumns, stepAfterSave, unfinishedStep } from '@/lib/sellerSignup'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Seller registration after the account exists (src/lib/sellerSignup.ts), for
// farmers and aggregators.
//   GET   — the slide still to fill and the answers so far, so a seller who
//           stopped half way continues from any phone. step null = nothing to do.
//   PATCH — { done: 'place' | 'delivery', ...answers }: save everything up to
//           and including `done`.
//           { done: 'more', ...answers }: the optional slide, only what is filled.

const NO_STORE = { headers: { 'Cache-Control': 'no-store' } }
const BASE = 'account_type, name, phone, village, district, lat, lng, location_name, method, contact_person, farm_address, local_paid_by, local_delivery_charge, local_radius_km'
/** scripts/seller-signup-migration.sql; the rest works without them. */
const LATER = ['signup_step', 'delivery_days', 'org_type'] as const

async function readRow(supabase: ReturnType<typeof svc>, id: string): Promise<Record<string, unknown> | null> {
  const { result } = await dropMissingColumns(LATER, (later) => supabase.from('farmers').select([BASE, ...later].join(', ')).eq('id', id).maybeSingle())
  return result.data as unknown as Record<string, unknown> | null
}

export async function GET(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ step: null }, NO_STORE)
  const row = await readRow(supabase, me.id)
  const step = unfinishedStep(row)
  // Finished: the id lets this phone reopen the optional slide after a reload.
  if (!row || !step) return NextResponse.json({ step: null, id: me.id }, NO_STORE)
  return NextResponse.json({ step, id: me.id, answers: answersFromRow(row) }, NO_STORE)
}

export async function PATCH(req: NextRequest) {
  const supabase = svc()
  const me = await requireSeller(req, supabase)
  if (!me) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 })
  const lang = reqLang(req)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object' || !(isAccountStep(body.done) || body.done === 'more')) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  // The account decides what it is, never the form.
  const answers = cleanAnswers({ ...body, sells: me.account_type === 'aggregator' ? 'collect' : 'own' })

  let columns: Record<string, unknown>
  let next = null
  if (isAccountStep(body.done)) {
    const r = signupColumns(body.done, answers)
    if (!r.ok) return NextResponse.json({ error: tr(lang, r.error.en, r.error.te), step: r.step }, { status: 400 })
    next = stepAfterSave(unfinishedStep(await readRow(supabase, me.id)), body.done)
    columns = { ...r.columns, signup_step: next }
  } else {
    const bad = moreError(answers)
    if (bad) return NextResponse.json({ error: tr(lang, bad.en, bad.te), step: 'more' }, { status: 400 })
    columns = moreColumns(answers, ownPhotoCheck([me.id]))
    if (!Object.keys(columns).length) return NextResponse.json({ ok: true, step: null })
  }

  // No such column yet: save the other answers anyway. A seller must be able
  // to register on a database that is one migration behind.
  const later = SIGNUP_COLUMNS.filter((c) => c in columns)
  const { result: { error }, have } = await dropMissingColumns(later, (names) => {
    const gone = later.filter((c) => !names.includes(c))
    const kept = Object.fromEntries(Object.entries(columns).filter(([c]) => !(gone as string[]).includes(c)))
    const row = supabase.from('farmers')
    return (Object.keys(kept).length ? row.update(kept).eq('id', me.id).select('id') : row.select('id').eq('id', me.id)).maybeSingle()
  })
  if (have.length < later.length) console.warn('[YFF farmer/signup] not everything was kept: run scripts/seller-signup-migration.sql')
  if (error) {
    console.error('[YFF farmer/signup] save failed:', error.message)
    return NextResponse.json({ error: tr(lang, 'Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్ళీ ప్రయత్నించండి.') }, { status: 500 })
  }
  if (touchesFarmerText(columns)) translateFarmerAfterSave(me.id)
  return NextResponse.json({ ok: true, step: next })
}
