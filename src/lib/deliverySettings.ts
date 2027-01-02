/**
 * Delivery settings on the farmer's PROFILE (client card 2026-11-27).
 *
 * Set once, used by every produce: the cargo services in their area that take
 * ToPay, who pays for cargo, who pays for local delivery (and the charge), and
 * how far they deliver locally. Each produce then only picks HOW it goes —
 * Local, Cargo or Both (courierOptions.ts). The database copies these onto the
 * produce (scripts/delivery-settings-migration.sql), so buyers' screens read
 * the produce as before.
 */

import {
  KNOWN_CARGO_SERVICES, MAX_COURIER_CHARGE, cargoMinValue, COURIER_COLUMNS, applyCourierColumns, MAX_RADIUS_KM, normalizeCargoServices, cargoReady, localReady,
  type Msg as CourierMsg, type PaidBy, type ProfileDelivery,
} from '@/lib/courierOptions'
export { cargoReady, localReady, missingFor, CARGO_SETTINGS_MISSING, LOCAL_SETTINGS_MISSING } from '@/lib/courierOptions'
import type { SupabaseClient } from '@supabase/supabase-js'
import { dropMissingColumns, isMissingColumnError } from '@/lib/missingColumn'
import { formatDeliveryDays, parseDeliveryDays } from '@/lib/deliveryDays'

type Msg = { en: string; te: string }

export const DELIVERY_SETTINGS_COLUMNS = 'cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km'
/** Each came with its own migration, so a database may not have it yet. */
const LATER_COLUMNS = ['cargo_min_order', 'local_min_order', 'delivery_days'] as const

export type DeliverySettings = ProfileDelivery

export const EMPTY_SETTINGS: DeliverySettings = { cargoServices: [], cargoPaidBy: null, localPaidBy: null, localCharge: null, localRadiusKm: null, cargoMinOrder: null, localMinOrder: null }

const paid = (v: unknown): PaidBy | null => (v === 'farmer' || v === 'buyer' ? v : null)
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** A farmers row (or API answer) → settings. */
export function settingsFromRow(row: Record<string, unknown> | null | undefined): DeliverySettings {
  if (!row) return { ...EMPTY_SETTINGS }
  const days = parseDeliveryDays(row.delivery_days)
  return {
    cargoServices: normalizeCargoServices(row.cargo_services),
    cargoPaidBy: paid(row.cargo_paid_by),
    localPaidBy: paid(row.local_paid_by),
    localCharge: num(row.local_delivery_charge),
    localRadiusKm: num(row.local_radius_km),
    cargoMinOrder: cargoMinValue(row.cargo_min_order),
    localMinOrder: cargoMinValue(row.local_min_order),
    ...(days.length ? { deliveryDays: days } : {}),
  }
}

// ── The editor form ────────────────────────────────────────────────

export type SettingsForm = {
  cargoServices: string[]
  otherCargo: string
  cargoPaidBy: PaidBy | ''
  /** Optional ₹ minimum for a cargo order; '' = none. */
  cargoMin: string
  localPaidBy: PaidBy | ''
  localCharge: string
  localRadius: string
  /** Optional ₹ minimum for local home delivery; '' = none. */
  localMin: string
  /** Weekdays picked; absent = this screen did not ask, so nothing is changed. */
  days?: number[]
}

export function formFromSettings(s: DeliverySettings): SettingsForm {
  const known = new Set<string>(KNOWN_CARGO_SERVICES)
  return {
    cargoServices: s.cargoServices.filter((x) => known.has(x)),
    otherCargo: s.cargoServices.filter((x) => !known.has(x)).join(', '),
    cargoPaidBy: s.cargoPaidBy ?? '',
    cargoMin: s.cargoMinOrder ? String(s.cargoMinOrder) : '',
    localPaidBy: s.localPaidBy ?? '',
    localCharge: s.localCharge !== null && s.localCharge > 0 ? String(s.localCharge) : '',
    localRadius: s.localRadiusKm !== null ? String(s.localRadiusKm) : '',
    localMin: s.localMinOrder ? String(s.localMinOrder) : '',
    ...(s.deliveryDays ? { days: s.deliveryDays } : {}),
  }
}

/** The request body the editor sends. */
export function bodyFromForm(f: SettingsForm): Record<string, unknown> {
  return {
    cargo_services: [...f.cargoServices, ...normalizeCargoServices(f.otherCargo)],
    cargo_paid_by: f.cargoPaidBy || null,
    cargo_min_order: f.cargoMin,
    local_paid_by: f.localPaidBy || null,
    local_delivery_charge: f.localCharge,
    local_radius_km: f.localRadius,
    local_min_order: f.localMin,
    ...(f.days ? { delivery_days: f.days } : {}),
  }
}

/**
 * Check what is saved and turn it into farmers columns. Each part is
 * optional (a farmer who never sends by cargo leaves it empty), but a part
 * that is started must be complete. `inUse` = the courier types the farmer's
 * produce already use: the settings they rely on can't be emptied.
 */
export function validateSettings(
  body: Record<string, unknown>,
  inUse: { cargo: boolean; local: boolean } = { cargo: false, local: false },
): { ok: true; columns: Record<string, unknown>; settings: DeliverySettings } | { ok: false; error: Msg } {
  const raw = Array.isArray(body.cargo_services) ? body.cargo_services : []
  const services = normalizeCargoServices(raw)
  const cargoPaidBy = paid(body.cargo_paid_by)
  if (services.length && !cargoPaidBy) return fail('Who pays for cargo? Choose Buyer (ToPay) or I pay.', 'కార్గో ఖర్చు ఎవరు భరిస్తారు? కొనుగోలుదారు (ToPay) లేదా నేను ఎంచుకోండి.')
  // Optional minimum for a cargo order (2026-12-04): blank = none.
  const minRaw = num(body.cargo_min_order)
  if (minRaw !== null && cargoMinValue(minRaw) === null) return fail(`Minimum order for cargo must be ₹1 to ₹${MAX_COURIER_CHARGE}, or left blank.`, `కార్గో కనీస ఆర్డర్ ₹1 నుండి ₹${MAX_COURIER_CHARGE} ఉండాలి, లేదా ఖాళీగా వదలండి.`)
  if (!services.length && inUse.cargo) return fail('Some of your produce goes by cargo — keep at least one cargo service.', 'మీ కొన్ని ఉత్పత్తులు కార్గోలో వెళ్తాయి — కనీసం ఒక కార్గో సర్వీస్ ఉంచండి.')

  const localPaidBy = paid(body.local_paid_by)
  const radius = num(body.local_radius_km)
  if (radius !== null && (radius < 1 || radius > MAX_RADIUS_KM)) return fail(`Local delivery distance must be 1 to ${MAX_RADIUS_KM} km, or left blank.`, `లోకల్ డెలివరీ దూరం 1 నుండి ${MAX_RADIUS_KM} కి.మీ. ఉండాలి, లేదా ఖాళీగా వదలండి.`)
  let charge: number | null = null
  if (localPaidBy === 'buyer') {
    const c = num(body.local_delivery_charge)
    if (c === null) return fail('Enter the local delivery charge the buyer pays.', 'కొనుగోలుదారు చెల్లించే లోకల్ డెలివరీ ఛార్జ్ నమోదు చేయండి.')
    if (c <= 0 || c > MAX_COURIER_CHARGE) return fail('Delivery charge must be above 0. If it is free, choose "I pay".', 'డెలివరీ ఛార్జ్ 0 కంటే ఎక్కువ ఉండాలి. ఉచితమైతే "నేను భరిస్తా" ఎంచుకోండి.')
    charge = Math.round(c)
  }
  // Optional minimum for local home delivery (2026-12-17): blank = none.
  const localMinRaw = num(body.local_min_order)
  if (localMinRaw !== null && cargoMinValue(localMinRaw) === null) return fail(`Minimum order for home delivery must be ₹1 to ₹${MAX_COURIER_CHARGE}, or left blank.`, `ఇంటి డెలివరీ కనీస ఆర్డర్ ₹1 నుండి ₹${MAX_COURIER_CHARGE} ఉండాలి, లేదా ఖాళీగా వదలండి.`)
  if (!localPaidBy && inUse.local) return fail('Some of your produce is delivered locally — choose who pays for local delivery.', 'మీ కొన్ని ఉత్పత్తులు లోకల్‌గా డెలివరీ అవుతాయి — లోకల్ డెలివరీ ఖర్చు ఎవరు భరిస్తారో ఎంచుకోండి.')

  // Only when sent: a screen that does not show the days must not clear them.
  const days = 'delivery_days' in body ? parseDeliveryDays(body.delivery_days) : null

  const settings: DeliverySettings = {
    cargoServices: services,
    cargoPaidBy: services.length ? cargoPaidBy : null,
    localPaidBy,
    localCharge: charge,
    localRadiusKm: radius === null ? null : Math.round(radius),
    cargoMinOrder: services.length ? cargoMinValue(minRaw) : null,
    localMinOrder: localPaidBy ? cargoMinValue(localMinRaw) : null,
    ...(days?.length ? { deliveryDays: days } : {}),
  }
  return {
    ok: true,
    settings,
    columns: {
      cargo_services: settings.cargoServices,
      cargo_paid_by: settings.cargoPaidBy,
      local_paid_by: settings.localPaidBy,
      local_delivery_charge: settings.localCharge,
      local_radius_km: settings.localRadiusKm,
      cargo_min_order: settings.cargoMinOrder,
      local_min_order: settings.localMinOrder,
      ...(days ? { delivery_days: days.length ? days : null } : {}),
    },
  }
}

function fail(en: string, te: string): { ok: false; error: Msg } {
  return { ok: false, error: { en, te } }
}

/** Short lines for the produce form's summary. */
export function settingsSummary(s: DeliverySettings, L: (en: string, te: string) => string): { cargo: string | null; local: string | null } {
  const cargo = cargoReady(s)
    ? `${s.cargoServices.join(', ')} · ${s.cargoPaidBy === 'farmer' ? L('you pay', 'మీరు భరిస్తారు') : L('ToPay (buyer pays)', 'ToPay (కొనుగోలుదారు)')}${s.cargoMinOrder ? ` · ${L(`min ₹${s.cargoMinOrder}`, `కనీసం ₹${s.cargoMinOrder}`)}` : ''}`
    : null
  const km = s.localRadiusKm ?? 25
  const local = localReady(s)
    ? `${L(`Within ${km} km`, `${km} కి.మీ. లోపు`)} · ${s.localPaidBy === 'farmer' ? L('free for the buyer', 'కొనుగోలుదారుకు ఉచితం') : `₹${s.localCharge} ${L('per order', 'ఒక్కో ఆర్డర్')}`}${s.localMinOrder ? ` · ${L(`min ₹${s.localMinOrder}`, `కనీసం ₹${s.localMinOrder}`)}` : ''}${s.deliveryDays?.length ? ` · ${formatDeliveryDays(s.deliveryDays, L)}` : ''}`
    : null
  return { cargo, local }
}

// ── Server helpers ─────────────────────────────────────────────────

/**
 * A farmer's settings for a server route. `ready: false` = the migration has
 * not run (no columns yet) — routes then refuse Cargo / Both with
 * COURIER_NOT_READY and keep the old behaviour for Local.
 */
export async function loadSettings(db: SupabaseClient, farmerId: string): Promise<{ ready: boolean; settings: DeliverySettings; minReady?: boolean; localMinReady?: boolean; daysReady?: boolean }> {
  const { result: { data, error }, have } = await dropMissingColumns(LATER_COLUMNS, (later) =>
    db.from('farmers').select([DELIVERY_SETTINGS_COLUMNS, ...later].join(', ')).eq('id', farmerId).maybeSingle())
  if (error) {
    if (isMissingColumnError(error.message, 'cargo_paid_by') || isMissingColumnError(error.message, 'local_paid_by') || isMissingColumnError(error.message, 'cargo_services')) {
      return { ready: false, settings: { ...EMPTY_SETTINGS } }
    }
    return { ready: true, settings: { ...EMPTY_SETTINGS } }
  }
  return {
    ready: true,
    minReady: have.includes('cargo_min_order'),
    localMinReady: have.includes('local_min_order'),
    daysReady: have.includes('delivery_days'),
    settings: settingsFromRow(data as Record<string, unknown> | null),
  }
}

/** Did a produce save fail because the profile has no cargo services (the DB trigger)? */
export const isCargoProfileError = (msg: string | null | undefined): boolean => typeof msg === 'string' && msg.includes('CARGO_PROFILE_REQUIRED')

/**
 * For the produce save routes: when the request touches the delivery, check
 * the courier type against the farmer's profile and fill in the columns the
 * profile decides (the DB trigger does the same). null = fine / untouched.
 */
export async function applyProfileCourier(db: SupabaseClient, farmerId: string, payload: Record<string, unknown>): Promise<CourierMsg | null> {
  if (!COURIER_COLUMNS.some((c) => c in payload)) return null
  const { ready, settings } = await loadSettings(db, farmerId)
  return applyCourierColumns(payload, ready ? settings : null)
}

/**
 * Save a farmer's settings (the farmer's own route and the moderator's).
 * The courier types their produce already use decide what can't be emptied.
 * The DB trigger then re-copies the settings onto every delivered produce.
 */
export async function saveSettings(
  db: SupabaseClient,
  farmerId: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; settings: DeliverySettings } | { ok: false; error: Msg; status: number }> {
  const { data: used } = await db.from('produce_listings').select('courier_type').eq('farmer_id', farmerId).not('courier_type', 'is', null)
  const types = new Set(((used ?? []) as Array<{ courier_type: string }>).map((r) => r.courier_type))
  const inUse = { cargo: types.has('cargo') || types.has('both'), local: types.has('local') || types.has('both') }
  const v = validateSettings(body, inUse)
  if (!v.ok) return { ok: false, error: v.error, status: 400 }
  const columns = { ...v.columns }
  let { error } = await db.from('farmers').update(columns).eq('id', farmerId)
  // A later column whose migration has not run yet: save the rest, but don't
  // pretend a value the farmer set was kept.
  while (error) {
    const message = error.message
    const missing = LATER_COLUMNS.find((c) => c in columns && isMissingColumnError(message, c))
    if (!missing) break
    if (columns[missing]) return { ok: false, status: 503, error: NOT_SWITCHED_ON[missing] }
    delete columns[missing]
    ;({ error } = await db.from('farmers').update(columns).eq('id', farmerId))
  }
  if (error) {
    if (isMissingColumnError(error.message, 'cargo_paid_by') || isMissingColumnError(error.message, 'local_paid_by')) {
      return { ok: false, status: 503, error: { en: 'Delivery settings are not switched on yet. Please try again later.', te: 'డెలివరీ సెట్టింగ్స్ ఇంకా ప్రారంభం కాలేదు. తర్వాత మళ్ళీ ప్రయత్నించండి.' } }
    }
    if (isCargoProfileError(error.message)) return { ok: false, status: 400, error: CARGO_SETTINGS_MISSING_MSG }
    return { ok: false, status: 500, error: { en: 'Could not save. Please try again.', te: 'సేవ్ కాలేదు. మళ్ళీ ప్రయత్నించండి.' } }
  }
  return { ok: true, settings: v.settings }
}

const NOT_SWITCHED_ON: Record<(typeof LATER_COLUMNS)[number], Msg> = {
  local_min_order: { en: 'Minimum order for home delivery is not switched on yet. Leave it blank for now.', te: 'ఇంటి డెలివరీ కనీస ఆర్డర్ ఇంకా ప్రారంభం కాలేదు. ప్రస్తుతానికి ఖాళీగా వదలండి.' },
  cargo_min_order: { en: 'Minimum order for cargo is not switched on yet. Leave it blank for now.', te: 'కార్గో కనీస ఆర్డర్ ఇంకా ప్రారంభం కాలేదు. ప్రస్తుతానికి ఖాళీగా వదలండి.' },
  delivery_days: { en: 'Delivery days are not switched on yet. Please try again later.', te: 'డెలివరీ రోజులు ఇంకా ప్రారంభం కాలేదు. తర్వాత మళ్ళీ ప్రయత్నించండి.' },
}

const CARGO_SETTINGS_MISSING_MSG: Msg = {
  en: 'Some of your produce goes by cargo — keep at least one cargo service.',
  te: 'మీ కొన్ని ఉత్పత్తులు కార్గోలో వెళ్తాయి — కనీసం ఒక కార్గో సర్వీస్ ఉంచండి.',
}

/** The same message for a moderator, who edits someone else's profile. */
export const forModerator = (en: string): string => en.replace(/\byour profile\b/g, 'the farmer’s profile').replace(/^Some of your produce/, 'Some of this farmer’s produce')
