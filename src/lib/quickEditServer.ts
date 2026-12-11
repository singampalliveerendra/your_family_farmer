import type { SupabaseClient } from '@supabase/supabase-js'
import {
  QUICK_EDIT_LISTING_COLUMNS, MAX_QUICK_EDIT_ROWS, latestHarvests, olderHarvests, planQuickEdit, previewRow, quickEditRow,
  type QuickEditChange, type QuickEditHarvest, type QuickEditListing, type QuickEditRow, type Msg,
} from '@/lib/quickEdit'
import { SELLING_PLAN_REQUIRED, isSellingPlanError } from '@/lib/sellingLock'
import { PACKS_NOT_READY, isPackColumnMissing } from '@/lib/packPricing'
import { UUID_RE } from '@/lib/sellerAuth'

/* The quick edit's reads and writes, shared by the seller route
 * (/api/farmer/quick-edit) and the moderator route (/api/moderator/quick-edit)
 * so the two can never drift — the caller has already decided whose produce
 * (`farmerId`) may be touched. Every write is pinned to that farmer and is a
 * compare-and-set on the values read at load, so an order (or another editor)
 * landing in between is reported, never overwritten. The audit_log trigger
 * records each change (history). */

/** Ids per request: a long .in() list makes a URL PostgREST may refuse. */
const ID_CHUNK = 100
const chunks = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / ID_CHUNK) }, (_, i) => list.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK))

async function load(supabase: SupabaseClient, farmerId: string, ids?: string[]) {
  let rows: QuickEditListing[] = []
  for (const part of ids ? chunks(ids) : [null]) {
    let q = supabase.from('produce_listings').select(QUICK_EDIT_LISTING_COLUMNS).eq('farmer_id', farmerId)
    q = part ? q.in('id', part) : q.neq('status', 'rejected')
    const { data, error } = await q.order('name', { ascending: true })
    if (error) throw new Error(error.message)
    rows = rows.concat((data ?? []) as unknown as QuickEditListing[])
  }
  let harvests: QuickEditHarvest[] = []
  for (const part of chunks(rows.map((l) => l.id))) {
    const { data, error } = await supabase
      .from('harvests')
      .select('id, produce_listing_id, harvested_at, stock_qty, paused')
      .in('produce_listing_id', part)
    if (error) throw new Error(error.message)
    harvests = harvests.concat((data ?? []) as QuickEditHarvest[])
  }
  const latest = latestHarvests(harvests)
  return { rows, latest, older: olderHarvests(harvests, latest) }
}

/** Every produce of the farmer, as the quick-edit screen shows it. */
export async function loadQuickEditRows(supabase: SupabaseClient, farmerId: string): Promise<QuickEditRow[]> {
  const { rows, latest, older } = await load(supabase, farmerId)
  return rows.map((l) => quickEditRow(l, latest.get(l.id), older.get(l.id)))
}

export type QuickEditResult = { id: string; name: string; ok: boolean; changed: boolean; error?: Msg; warning?: Msg; row?: QuickEditRow }

export const TOO_MANY_ROWS: Msg = { en: `Too many rows in one save (most ${MAX_QUICK_EDIT_ROWS}).`, te: `ఒకేసారి చాలా వరుసలు (గరిష్టం ${MAX_QUICK_EDIT_ROWS}).` }

/** Read the request body's changes; null when it is not a usable list. */
export function parseQuickEditChanges(body: unknown): QuickEditChange[] | null {
  const list = (body as { changes?: unknown } | null)?.changes
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_QUICK_EDIT_ROWS) return null
  const out: QuickEditChange[] = []
  for (const c of list) {
    if (!c || typeof c !== 'object') return null
    const o = c as Record<string, unknown>
    if (typeof o.id !== 'string' || !UUID_RE.test(o.id)) return null
    const e = o.expected && typeof o.expected === 'object' && !Array.isArray(o.expected) ? (o.expected as Record<string, unknown>) : null
    out.push({
      id: o.id, price: o.price, wholesalePrice: o.wholesalePrice, stock: o.stock,
      priceBasis: o.priceBasis === 'unit' ? 'unit' : 'pack',
      ...(e ? { expected: Object.fromEntries(['price', 'wholesalePrice', 'stock'].filter((k) => k in e).map((k) => [k, e[k]])) } : {}),
      clearOlder: o.clearOlder === true,
    })
  }
  return out
}

/** Is the body's list too long (vs. just bad)? For a clearer message. */
export function tooManyChanges(body: unknown): boolean {
  const list = (body as { changes?: unknown } | null)?.changes
  return Array.isArray(list) && list.length > MAX_QUICK_EDIT_ROWS
}

const CHANGED_MEANWHILE: Msg = {
  en: 'This changed just now (an order or another person). Check the new value and save again.',
  te: 'ఇది ఇప్పుడే మారింది (ఆర్డర్ లేదా మరొకరు). కొత్త విలువ చూసి మళ్లీ సేవ్ చేయండి.',
}

/** Add "column still holds what we read" to an update (null → IS NULL). */
function guarded<Q extends { eq: (c: string, v: unknown) => Q; is: (c: string, v: null) => Q }>(q: Q, guard: Record<string, number | null>): Q {
  for (const [col, v] of Object.entries(guard)) q = v === null ? q.is(col, null) : q.eq(col, v)
  return q
}

/**
 * Apply the changes row by row. One bad row never blocks the others: each
 * comes back with ok / its own error (and its CURRENT values, so the screen
 * can show what changed), so the screen can mark just that row.
 */
export async function applyQuickEdit(supabase: SupabaseClient, farmerId: string, changes: QuickEditChange[], dryRun = false): Promise<QuickEditResult[]> {
  const ids = Array.from(new Set(changes.map((c) => c.id)))
  const { rows, latest, older } = await load(supabase, farmerId, ids)
  const byId = new Map(rows.map((l) => [l.id, l]))
  const results: QuickEditResult[] = []
  // Rows whose compare-and-set lost: re-read once at the end for their current values.
  const stale: QuickEditResult[] = []

  for (const change of changes) {
    const saved = byId.get(change.id)
    if (!saved) {
      results.push({ id: change.id, name: '', ok: false, changed: false, error: { en: 'Produce not found or not yours.', te: 'ఉత్పత్తి కనబడలేదు లేదా మీది కాదు.' } })
      continue
    }
    const name = String(saved.name ?? '')
    const harvest = latest.get(saved.id) ?? null
    const old = older.get(saved.id) ?? []
    const plan = planQuickEdit(saved, harvest, change, old)
    const now = () => quickEditRow(saved, harvest, old)
    if (!plan.ok) { results.push({ id: saved.id, name, ok: false, changed: false, error: plan.error, row: now() }); continue }
    if (plan.unchanged) { results.push({ id: saved.id, name, ok: true, changed: false, row: now() }); continue }
    // Excel preview: the same checks, nothing written.
    if (dryRun) { results.push({ id: saved.id, name, ok: true, changed: true, row: previewRow(saved, harvest, plan, old) }); continue }

    let next: QuickEditListing = saved
    const priceSaved = Object.keys(plan.listing).length > 0
    if (priceSaved) {
      const { data, error } = await guarded(
        supabase.from('produce_listings').update(plan.listing).eq('id', saved.id).eq('farmer_id', farmerId),
        plan.guard,
      ).select(QUICK_EDIT_LISTING_COLUMNS)
      if (error) {
        const msg = error.message
        const err: Msg = isSellingPlanError(msg) ? SELLING_PLAN_REQUIRED
          : isPackColumnMissing(msg) ? PACKS_NOT_READY
          : { en: 'Could not save. Please try again.', te: 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.' }
        if (!isSellingPlanError(msg)) console.error('[YFF quick-edit] listing save failed:', msg)
        results.push({ id: saved.id, name, ok: false, changed: false, error: err, row: now() })
        continue
      }
      if (!data?.length) {
        const r: QuickEditResult = { id: saved.id, name, ok: false, changed: false, error: CHANGED_MEANWHILE }
        results.push(r); stale.push(r)
        continue
      }
      next = (data as unknown as QuickEditListing[])[0]
      byId.set(saved.id, next)
    }

    let nextHarvest = harvest
    if (plan.harvest) {
      const { data, error } = await guarded(
        supabase.from('harvests').update({ stock_qty: plan.harvest.stock_qty }).eq('id', plan.harvest.id).eq('produce_listing_id', saved.id),
        { stock_qty: plan.harvestGuard },
      ).select('id')
      if (error || !data?.length) {
        if (error) console.error('[YFF quick-edit] harvest save failed:', error.message)
        const why = error
          ? { en: 'could not be saved. Please try again.', te: 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.' }
          : { en: 'changed just now (an order?). Check it and save again.', te: 'ఇప్పుడే మారింది (ఆర్డర్?). సరిచూసి మళ్లీ సేవ్ చేయండి.' }
        const r: QuickEditResult = {
          id: saved.id, name, ok: false, changed: priceSaved,
          error: priceSaved
            ? { en: `Price saved, but the stock ${why.en}`, te: `ధర సేవ్ అయింది, కానీ స్టాక్ ${why.te}` }
            : { en: `The stock ${why.en}`, te: `స్టాక్ ${why.te}` },
          row: quickEditRow(next, harvest, old),
        }
        results.push(r)
        if (!error) stale.push(r)
        continue
      }
      nextHarvest = harvest ? { ...harvest, stock_qty: plan.harvest.stock_qty } : null
      if (nextHarvest) latest.set(saved.id, nextHarvest)
    }

    // Older harvests → 0, each only if it still holds what we read.
    let left = old
    let warning: Msg | undefined
    if (plan.clearOlder.length) {
      const missed: string[] = []
      for (const h of plan.clearOlder) {
        const { data } = await supabase.from('harvests').update({ stock_qty: 0 }).eq('id', h.id).eq('produce_listing_id', saved.id).eq('stock_qty', h.stock_qty).select('id')
        if (!data?.length) missed.push(h.id)
      }
      left = old.filter((h) => missed.includes(h.id))
      older.set(saved.id, left)
      if (missed.length) {
        warning = { en: 'An older harvest changed just now and was not set to 0. Check it.', te: 'పాత కోత ఒకటి ఇప్పుడే మారింది, 0 చేయలేదు. సరిచూడండి.' }
        stale.push({ id: saved.id, name, ok: true, changed: true })
      }
    }
    results.push({ id: saved.id, name, ok: true, changed: true, row: quickEditRow(next, nextHarvest, left), ...(warning ? { warning } : {}) })
  }

  // Current values for rows that lost a race, so the screen shows what is true now.
  if (stale.length) {
    const fresh = await load(supabase, farmerId, Array.from(new Set(stale.map((r) => r.id))))
    for (const l of fresh.rows) {
      const row = quickEditRow(l, fresh.latest.get(l.id), fresh.older.get(l.id))
      for (const r of results) if (r.id === l.id) r.row = row
    }
  }
  return results
}

// ── The Excel upload's remembered matching (farmers.import_mapping) ──

/** Saved column choices per sheet layout + "this name in my sheet = that produce". */
export type ImportMapping = {
  formats?: Record<string, Record<string, unknown>>
  aliases?: Record<string, string>
}

const MAX_MAPPING_BYTES = 64 * 1024

/** The farmer's saved matching, or null (none yet / column not migrated). */
export async function loadImportMapping(supabase: SupabaseClient, farmerId: string): Promise<ImportMapping | null> {
  const { data, error } = await supabase.from('farmers').select('import_mapping').eq('id', farmerId).maybeSingle()
  if (error) return null // scripts/import-mapping-migration.sql not run: matching is just not remembered
  const m = (data as { import_mapping?: unknown } | null)?.import_mapping
  return m && typeof m === 'object' && !Array.isArray(m) ? (m as ImportMapping) : null
}

/** The account's sheet preset ('godhan' = the "Upload GoDhan sheet" button), or null. */
export async function loadSheetPreset(supabase: SupabaseClient, farmerId: string): Promise<'godhan' | null> {
  const { data, error } = await supabase.from('farmers').select('sheet_preset').eq('id', farmerId).maybeSingle()
  if (error) return null // scripts/sheet-preset-migration.sql not run: no button
  return (data as { sheet_preset?: unknown } | null)?.sheet_preset === 'godhan' ? 'godhan' : null
}

/** Clean a mapping from a request: only the known shape, size-capped. */
export function cleanImportMapping(raw: unknown): ImportMapping | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const out: ImportMapping = { formats: {}, aliases: {} }
  if (r.formats && typeof r.formats === 'object' && !Array.isArray(r.formats)) {
    for (const [k, v] of Object.entries(r.formats as Record<string, unknown>).slice(-20)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && k.length <= 2000) out.formats![k] = v as Record<string, unknown>
    }
  }
  if (r.aliases && typeof r.aliases === 'object' && !Array.isArray(r.aliases)) {
    for (const [k, v] of Object.entries(r.aliases as Record<string, unknown>).slice(-3000)) {
      if (typeof v === 'string' && (UUID_RE.test(v) || v === 'skip') && k.length <= 200) out.aliases![k] = v
    }
  }
  return JSON.stringify(out).length <= MAX_MAPPING_BYTES ? out : null
}

/** Save it; best-effort (a failure only means it is asked again next time). */
export async function saveImportMapping(supabase: SupabaseClient, farmerId: string, mapping: ImportMapping): Promise<void> {
  const { error } = await supabase.from('farmers').update({ import_mapping: mapping }).eq('id', farmerId)
  if (error) console.warn('[YFF quick-edit] import mapping not saved:', error.message)
}

/** The body's flags next to `changes`. */
export function parseQuickEditOptions(body: unknown): { dryRun: boolean; importMapping: ImportMapping | null } {
  const b = (body ?? {}) as Record<string, unknown>
  return { dryRun: b.dryRun === true, importMapping: cleanImportMapping(b.importMapping) }
}
