import type { SupabaseClient } from '@supabase/supabase-js'
import {
  QUICK_EDIT_LISTING_COLUMNS, MAX_QUICK_EDIT_ROWS, latestHarvests, planQuickEdit, previewRow, quickEditRow,
  type QuickEditChange, type QuickEditHarvest, type QuickEditListing, type QuickEditRow, type Msg,
} from '@/lib/quickEdit'
import { SELLING_PLAN_REQUIRED, isSellingPlanError } from '@/lib/sellingLock'
import { PACKS_NOT_READY, isPackColumnMissing } from '@/lib/packPricing'
import { UUID_RE } from '@/lib/sellerAuth'

/* The quick edit's reads and writes, shared by the seller route
 * (/api/farmer/quick-edit) and the moderator route (/api/moderator/quick-edit)
 * so the two can never drift — the caller has already decided whose produce
 * (`farmerId`) may be touched. Every write is pinned to that farmer. The
 * audit_log trigger records each change (history). */

async function load(supabase: SupabaseClient, farmerId: string, ids?: string[]) {
  let q = supabase.from('produce_listings').select(QUICK_EDIT_LISTING_COLUMNS).eq('farmer_id', farmerId)
  if (ids) q = q.in('id', ids)
  else q = q.neq('status', 'rejected')
  const { data: listings, error } = await q.order('name', { ascending: true })
  if (error) throw new Error(error.message)
  const rows = (listings ?? []) as unknown as QuickEditListing[]
  const listingIds = rows.map((l) => l.id)
  let harvests: QuickEditHarvest[] = []
  if (listingIds.length) {
    const { data, error: hErr } = await supabase
      .from('harvests')
      .select('id, produce_listing_id, harvested_at, stock_qty, paused')
      .in('produce_listing_id', listingIds)
    if (hErr) throw new Error(hErr.message)
    harvests = (data ?? []) as QuickEditHarvest[]
  }
  return { rows, latest: latestHarvests(harvests) }
}

/** Every produce of the farmer, as the quick-edit screen shows it. */
export async function loadQuickEditRows(supabase: SupabaseClient, farmerId: string): Promise<QuickEditRow[]> {
  const { rows, latest } = await load(supabase, farmerId)
  return rows.map((l) => quickEditRow(l, latest.get(l.id)))
}

export type QuickEditResult = { id: string; name: string; ok: boolean; changed: boolean; error?: Msg; row?: QuickEditRow }

/** Read the request body's changes; null when it is not a usable list. */
export function parseQuickEditChanges(body: unknown): QuickEditChange[] | null {
  const list = (body as { changes?: unknown } | null)?.changes
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_QUICK_EDIT_ROWS) return null
  const out: QuickEditChange[] = []
  for (const c of list) {
    if (!c || typeof c !== 'object') return null
    const o = c as Record<string, unknown>
    if (typeof o.id !== 'string' || !UUID_RE.test(o.id)) return null
    out.push({ id: o.id, price: o.price, wholesalePrice: o.wholesalePrice, stock: o.stock, priceBasis: o.priceBasis === 'unit' ? 'unit' : 'pack' })
  }
  return out
}

/**
 * Apply the changes row by row. One bad row never blocks the others: each
 * comes back with ok / its own error, so the screen can mark just that row.
 */
export async function applyQuickEdit(supabase: SupabaseClient, farmerId: string, changes: QuickEditChange[], dryRun = false): Promise<QuickEditResult[]> {
  const { rows, latest } = await load(supabase, farmerId, Array.from(new Set(changes.map((c) => c.id))))
  const byId = new Map(rows.map((l) => [l.id, l]))
  const results: QuickEditResult[] = []

  for (const change of changes) {
    const saved = byId.get(change.id)
    if (!saved) {
      results.push({ id: change.id, name: '', ok: false, changed: false, error: { en: 'Produce not found or not yours.', te: 'ఉత్పత్తి కనబడలేదు లేదా మీది కాదు.' } })
      continue
    }
    const name = String(saved.name ?? '')
    const harvest = latest.get(saved.id) ?? null
    const plan = planQuickEdit(saved, harvest, change)
    if (!plan.ok) { results.push({ id: saved.id, name, ok: false, changed: false, error: plan.error }); continue }
    if (plan.unchanged) { results.push({ id: saved.id, name, ok: true, changed: false, row: quickEditRow(saved, harvest) }); continue }
    // Excel preview: the same checks, nothing written.
    if (dryRun) { results.push({ id: saved.id, name, ok: true, changed: true, row: previewRow(saved, harvest, plan) }); continue }

    let next: QuickEditListing = saved
    if (Object.keys(plan.listing).length) {
      const { data, error } = await supabase
        .from('produce_listings')
        .update(plan.listing)
        .eq('id', saved.id)
        .eq('farmer_id', farmerId)
        .select(QUICK_EDIT_LISTING_COLUMNS)
      if (error || !data?.length) {
        const msg = error?.message ?? ''
        const err: Msg = isSellingPlanError(msg) ? SELLING_PLAN_REQUIRED
          : isPackColumnMissing(msg) ? PACKS_NOT_READY
          : { en: 'Could not save. Please try again.', te: 'సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.' }
        if (!isSellingPlanError(msg)) console.error('[YFF quick-edit] listing save failed:', msg)
        results.push({ id: saved.id, name, ok: false, changed: false, error: err })
        continue
      }
      next = (data as unknown as QuickEditListing[])[0]
      byId.set(saved.id, next)
    }

    let nextHarvest = harvest
    if (plan.harvest) {
      const { error } = await supabase
        .from('harvests')
        .update({ stock_qty: plan.harvest.stock_qty })
        .eq('id', plan.harvest.id)
        .eq('produce_listing_id', saved.id)
      if (error) {
        console.error('[YFF quick-edit] harvest save failed:', error.message)
        const priceSaved = Object.keys(plan.listing).length > 0
        results.push({
          id: saved.id, name, ok: false, changed: priceSaved,
          error: priceSaved
            ? { en: 'Price saved, but the stock could not be saved. Please try again.', te: 'ధర సేవ్ అయింది, కానీ స్టాక్ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.' }
            : { en: 'Could not save the stock. Please try again.', te: 'స్టాక్ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి.' },
          row: quickEditRow(next, harvest),
        })
        continue
      }
      nextHarvest = harvest ? { ...harvest, stock_qty: plan.harvest.stock_qty } : null
      if (nextHarvest) latest.set(saved.id, nextHarvest)
    }
    results.push({ id: saved.id, name, ok: true, changed: true, row: quickEditRow(next, nextHarvest) })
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
