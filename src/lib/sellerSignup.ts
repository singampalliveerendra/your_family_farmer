import { MAX_COURIER_CHARGE, MAX_RADIUS_KM } from '@/lib/courierOptions'
import { parseDeliveryDays } from '@/lib/deliveryDays'

/* Seller registration: four slides, never a long form (client, 2027-01-02).
 *
 *             farmer                              aggregator
 *   account   I sell · name · mobile · password   the same + the agreement
 *   place     village + farming method            type · contact person · centre
 *   delivery  which days, how far, what charge    the same
 *   more      OPTIONAL, Skip or Continue: photos, farm size, How we grow
 *                                                 photos, How we aggregate, proof
 *   ready     Add my first product / farmer
 *
 * The ACCOUNT is made after the first slide, so the rest is never lost and the
 * password is never kept on the phone. After `delivery` registration is done;
 * `more` only adds to a finished account. Pickup, cargo and bank are asked
 * later. The moderator's "Register new farmer" shows the same slides and rules.
 * Pure: the pages, the routes and the tests all use this. */

export type Msg = { en: string; te: string }

/** What they sell decides the account: their own = farmer, collected = aggregator. */
export type Sells = 'own' | 'collect'

/** The must-fill slides after the account exists. farmers.signup_step holds the one still to fill. */
export const ACCOUNT_STEPS = ['place', 'delivery'] as const
export type AccountStep = (typeof ACCOUNT_STEPS)[number]
/** The slides counted in "Step 2 of 4". */
export const COUNTED_STEPS = ['account', ...ACCOUNT_STEPS, 'more'] as const
export type CountedStep = (typeof COUNTED_STEPS)[number]
export const SIGNUP_STEPS = [...COUNTED_STEPS, 'ready'] as const
export type SignupStep = (typeof SIGNUP_STEPS)[number]

export const isAccountStep = (v: unknown): v is AccountStep => (ACCOUNT_STEPS as readonly unknown[]).includes(v)

export function nextAccountStep(s: AccountStep): AccountStep | null {
  return ACCOUNT_STEPS[ACCOUNT_STEPS.indexOf(s) + 1] ?? null
}

type SignupRow = { account_type?: string | null; signup_step?: string | null; village?: string | null }

/**
 * The slide this account still has to fill, or null when registration is done.
 * An older account with no village was never finished either: it could not add
 * a product.
 */
export function unfinishedStep(f: SignupRow | null | undefined): AccountStep | null {
  if (!f) return null
  if (!f.village?.trim()) return 'place'
  return isAccountStep(f.signup_step) ? f.signup_step : null
}

/** The page that continues it: the two kinds of seller log in at different places. */
export const signupPath = (accountType: string | null | undefined) => (accountType === 'aggregator' ? '/aggregator/signup' : '/farmer/signup')

/** What to store after `done` was saved. Going back to an earlier slide never undoes a later one. */
export function stepAfterSave(stored: AccountStep | null, done: AccountStep): AccountStep | null {
  if (stored === null) return null
  const next = nextAccountStep(done)
  if (next === null) return null
  return ACCOUNT_STEPS.indexOf(next) > ACCOUNT_STEPS.indexOf(stored) ? next : stored
}

// ── The answers ────────────────────────────────────────────────────

export const METHODS = ['natural', 'organic', 'low_chemical', 'chemical'] as const
export type Method = (typeof METHODS)[number]
// 'organic' means certified (scripts/migrations/20260812_farmer_method_organic.sql):
// buyers read it as a promise, so the card says so.
export const METHOD_CHOICES: Array<{ key: Method; en: string; te: string; sub: Msg }> = [
  { key: 'natural', en: 'Natural', te: 'సహజం', sub: { en: 'No chemicals', te: 'రసాయనాలు వాడము' } },
  { key: 'organic', en: 'Organic', te: 'సేంద్రీయ', sub: { en: 'With certificate', te: 'సర్టిఫికెట్ ఉంది' } },
  { key: 'low_chemical', en: 'Semi organic', te: 'తక్కువ రసాయన', sub: { en: 'Few chemicals', te: 'కొద్దిగా రసాయనాలు' } },
  { key: 'chemical', en: 'Chemical', te: 'రసాయన', sub: { en: 'Fertiliser, sprays', te: 'ఎరువులు, మందులు' } },
]
/** "I don't farm. I make food or crafts." Stored as no method at all: buyers
 *  must not read "Natural farming" about someone who does not farm. */
export const NO_FARM = 'none'

export const ORG_TYPES = ['individual', 'company', 'fpo', 'group'] as const
export type OrgType = (typeof ORG_TYPES)[number]
export const ORG_TYPE_CHOICES: Array<{ key: OrgType } & Msg> = [
  { key: 'individual', en: 'Individual', te: 'వ్యక్తి' },
  { key: 'company', en: 'Company', te: 'కంపెనీ' },
  { key: 'fpo', en: 'FPO', te: 'FPO' },
  { key: 'group', en: 'Group', te: 'గ్రూప్' },
]

export const FARM_SIZES = ['under_1', '1_to_5', '5_to_10', 'above_10'] as const
export type FarmSize = (typeof FARM_SIZES)[number]
export const FARM_SIZE_LABELS: Record<FarmSize, Msg> = {
  under_1: { en: 'Under 1 acre', te: '1 ఎకరం లోపు' },
  '1_to_5': { en: '1 to 5 acres', te: '1 నుండి 5 ఎకరాలు' },
  '5_to_10': { en: '5 to 10 acres', te: '5 నుండి 10 ఎకరాలు' },
  above_10: { en: 'Above 10 acres', te: '10 ఎకరాల పైన' },
}
/** A stored range in words; null for anything else. */
export const farmSizeLabel = (v: unknown): Msg | null => ((FARM_SIZES as readonly unknown[]).includes(v) ? FARM_SIZE_LABELS[v as FarmSize] : null)

export const PROOF_TYPES = ['udyam', 'gst', 'fssai', 'fpo'] as const
export type ProofType = (typeof PROOF_TYPES)[number]
export const PROOF_LABELS: Record<ProofType, string> = { udyam: 'Udyam', gst: 'GST', fssai: 'FSSAI', fpo: 'FPO' }

/** One-tap answers; "Other" opens a box. */
export const DISTANCE_CHOICES = ['5', '10', '25'] as const
export const CHARGE_CHOICES = ['0', '20', '30', '50'] as const

export type SignupAnswers = {
  sells: Sells
  /** The farmer's name, or the organisation's. */
  name: string
  phone: string
  village: string
  district: string
  lat: number | null
  lng: number | null
  locationName: string
  method: Method | typeof NO_FARM | ''
  orgType: OrgType | ''
  contactPerson: string
  /** The collection centre's. */
  address: string
  days: number[]
  /** km, as typed; '' = not answered. */
  radiusKm: string
  /** ₹, as typed; '0' = free; '' = not answered. */
  charge: string
  // The optional slide.
  photoUrl: string
  coverUrl: string
  farmSize: FarmSize | ''
  /** How we grow / How we make it / How we aggregate. */
  about: string
  proofType: ProofType | ''
  proofNo: string
  proofUrl: string
}

export const EMPTY_ANSWERS: SignupAnswers = {
  sells: 'own', name: '', phone: '', village: '', district: '', lat: null, lng: null, locationName: '', method: '',
  orgType: '', contactPerson: '', address: '', days: [], radiusKm: '', charge: '',
  photoUrl: '', coverUrl: '', farmSize: '', about: '', proofType: '', proofNo: '', proofUrl: '',
}
/** Anything typed or tapped, besides "I sell"? An untouched form is not worth keeping. */
export const hasAnswers = (a: SignupAnswers) => JSON.stringify({ ...a, sells: 'own' }) !== JSON.stringify(EMPTY_ANSWERS)
export const makesOnly = (a: SignupAnswers) => a.sells === 'own' && a.method === NO_FARM

/** Ready phrases for the long box: one tap each, typed or spoken words welcome too. */
export function aboutPhrases(a: SignupAnswers): Msg[] {
  if (a.sells === 'collect') return [
    { en: 'Bought direct from farmers', te: 'నేరుగా రైతుల నుండి కొంటాము' },
    { en: 'Sorted and cleaned', te: 'వేరు చేసి శుభ్రం చేస్తాము' },
    { en: 'Sent the same day', te: 'అదే రోజు పంపిస్తాము' },
  ]
  if (makesOnly(a)) return [
    { en: 'Made at home', te: 'ఇంట్లో చేస్తాము' },
    { en: 'Made by hand', te: 'చేతితో చేస్తాము' },
    { en: 'No colours added', te: 'రంగులు కలపము' },
  ]
  return [
    // Only for a farm that said so: buyers read it as a promise.
    ...(a.method === 'natural' ? [{ en: 'No chemicals', te: 'రసాయనాలు వాడము' }] : []),
    { en: 'Cow dung manure', te: 'పశువుల ఎరువు' },
    { en: 'Jeevamrutham', te: 'జీవామృతం' },
    ...(a.method === 'natural' ? [] : [{ en: 'Drip water', te: 'డ్రిప్ నీరు' }]),
  ]
}
export const hasPhrase = (about: string, phrase: string) => about.split(/[,\n]/).some((p) => p.trim().replace(/\.$/, '') === phrase)
/** Tap to add, tap again to take it out. Whatever else was typed stays. */
export function togglePhrase(about: string, phrase: string): string {
  if (!hasPhrase(about, phrase)) return about.trim() ? `${about.trim().replace(/[,.]$/, '')}, ${phrase}` : phrase
  return about.split(',').map((p) => p.trim()).filter((p) => p && p.replace(/\.$/, '') !== phrase).join(', ')
}

export const MAX_ABOUT = 800
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const coord = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null)
const whole = (v: unknown): number | null => {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : ''
  return /^\d{1,6}$/.test(s) ? Number(s) : null
}

/** A saved draft or an API answer, whatever is in it, as safe answers. */
export function cleanAnswers(raw: unknown): SignupAnswers {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const lat = coord(r.lat, -90, 90)
  const lng = coord(r.lng, -180, 180)
  const number = (v: unknown) => { const n = whole(v); return n === null ? '' : String(n) }
  const pick = <T extends string>(list: readonly T[], v: unknown): T | '' => ((list as readonly unknown[]).includes(v) ? (v as T) : '')
  const photo = (v: unknown) => (typeof v === 'string' && v.length <= 500 && /^https?:\/\//.test(v) ? v : '')
  return {
    sells: r.sells === 'collect' ? 'collect' : 'own',
    name: typeof r.name === 'string' ? r.name.slice(0, 80) : '',
    phone: typeof r.phone === 'string' ? r.phone.replace(/\D/g, '').slice(-10) : '',
    village: text(r.village, 100),
    district: text(r.district, 100),
    lat: lat !== null && lng !== null ? lat : null,
    lng: lat !== null && lng !== null ? lng : null,
    locationName: text(r.locationName, 200),
    method: pick([...METHODS, NO_FARM], r.method),
    orgType: pick(ORG_TYPES, r.orgType),
    contactPerson: typeof r.contactPerson === 'string' ? r.contactPerson.slice(0, 80) : '',
    address: typeof r.address === 'string' ? r.address.slice(0, 300) : '',
    days: parseDeliveryDays(r.days),
    radiusKm: number(r.radiusKm),
    charge: number(r.charge),
    photoUrl: photo(r.photoUrl),
    coverUrl: photo(r.coverUrl),
    farmSize: pick(FARM_SIZES, r.farmSize),
    about: typeof r.about === 'string' ? r.about.slice(0, MAX_ABOUT) : '',
    proofType: pick(PROOF_TYPES, r.proofType),
    proofNo: typeof r.proofNo === 'string' ? r.proofNo.slice(0, 40) : '',
    proofUrl: photo(r.proofUrl),
  }
}

/** What is typed on this phone wins; anything left empty comes from the account. */
export function mergeAnswers(saved: SignupAnswers, draft: SignupAnswers | null): SignupAnswers {
  if (!draft) return saved
  // The place is one answer: a village from one and a map point from the other would not match.
  const place = draft.village ? draft : saved
  return {
    // The account decides what it is; the optional slide lives on this phone until Continue.
    ...draft,
    sells: saved.sells,
    name: draft.name.trim() ? draft.name : saved.name,
    phone: saved.phone || draft.phone,
    village: place.village, district: place.district, lat: place.lat, lng: place.lng, locationName: place.locationName,
    method: draft.method || saved.method,
    orgType: draft.orgType || saved.orgType,
    contactPerson: draft.contactPerson.trim() ? draft.contactPerson : saved.contactPerson,
    address: draft.address.trim() ? draft.address : saved.address,
    days: draft.days.length ? draft.days : saved.days,
    radiusKm: draft.radiusKm || saved.radiusKm,
    charge: draft.charge || saved.charge,
  }
}

// ── Checks: one per screen, the same on the phone and on the server ──
// Worded to fit both the farmer and the moderator who fills it in for them.

export function stepError(step: AccountStep, a: SignupAnswers): Msg | null {
  if (step === 'place') {
    if (a.sells === 'collect' && !a.orgType) return { en: 'Tap the type of organisation.', te: 'సంస్థ రకం ఎంచుకోండి.' }
    if (a.sells === 'collect' && !a.contactPerson.trim()) return { en: 'Enter the contact person’s name.', te: 'సంప్రదించాల్సిన వ్యక్తి పేరు నమోదు చేయండి.' }
    if (!a.village.trim()) return { en: 'Set the village first.', te: 'ముందు ఊరు పెట్టండి.' }
    if (!a.district.trim()) return { en: 'Enter the district.', te: 'జిల్లా నమోదు చేయండి.' }
    if (a.sells === 'collect') return a.address.trim() ? null : { en: 'Enter the collection centre address.', te: 'సేకరణ కేంద్రం చిరునామా నమోదు చేయండి.' }
    return a.method ? null : { en: 'Tap the farming method.', te: 'సాగు పద్ధతి ఎంచుకోండి.' }
  }
  if (!a.days.length) return { en: 'Tap the delivery days.', te: 'డెలివరీ రోజులు ఎంచుకోండి.' }
  const km = whole(a.radiusKm)
  if (km === null) return { en: 'Choose the delivery distance.', te: 'డెలివరీ దూరం ఎంచుకోండి.' }
  if (km < 1 || km > MAX_RADIUS_KM) return { en: `Distance must be 1 to ${MAX_RADIUS_KM} km.`, te: `దూరం 1 నుండి ${MAX_RADIUS_KM} కి.మీ. ఉండాలి.` }
  const charge = whole(a.charge)
  if (charge === null) return { en: 'Choose the delivery charge.', te: 'డెలివరీ ఛార్జ్ ఎంచుకోండి.' }
  if (charge > MAX_COURIER_CHARGE) return { en: 'That delivery charge is too high.', te: 'ఆ డెలివరీ ఛార్జ్ చాలా ఎక్కువ.' }
  return null
}

/** The first slide. password null = not asked: the moderator's form, or the account exists. */
export function accountError(a: SignupAnswers, password: string | null): Msg | null {
  if (!a.name.trim()) return a.sells === 'collect' ? { en: 'Enter the organisation name.', te: 'సంస్థ పేరు నమోదు చేయండి.' } : { en: 'Enter the name.', te: 'పేరు నమోదు చేయండి.' }
  if (!/^[6-9]\d{9}$/.test(a.phone)) return { en: 'Enter a 10-digit mobile number.', te: '10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి.' }
  if (password !== null && password.length < 6) return { en: 'Password must be at least 6 characters.', te: 'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.' }
  return null
}

const line = (s: string) => s.replace(/\s+/g, ' ').trim()

/** One slide's answers as farmers columns. Call after stepError says it is fine. */
export function stepColumns(step: AccountStep, a: SignupAnswers): Record<string, unknown> {
  if (step === 'place') {
    return {
      village: a.village.trim(), district: a.district.trim(), lat: a.lat, lng: a.lng, location_name: a.lat === null ? null : a.locationName || a.village.trim(),
      // An aggregator's method is fixed when the account is made.
      ...(a.sells === 'collect'
        ? { org_type: a.orgType, contact_person: line(a.contactPerson), farm_address: line(a.address) }
        : { method: a.method === NO_FARM ? null : a.method }),
    }
  }
  const charge = Number(a.charge)
  // Only the home-delivery part: cargo a seller already set up is not touched.
  return {
    delivery_days: a.days,
    local_radius_km: Number(a.radiusKm),
    local_paid_by: charge > 0 ? 'buyer' : 'farmer',
    local_delivery_charge: charge > 0 ? charge : null,
  }
}

/**
 * Everything answered up to and including `done`, as columns. Each save sends
 * all the answers so far, so one that was lost on a bad network is repaired by
 * the next one.
 */
export function signupColumns(done: AccountStep, a: SignupAnswers): { ok: true; columns: Record<string, unknown> } | { ok: false; step: AccountStep; error: Msg } {
  const columns: Record<string, unknown> = a.name.trim() ? { name: line(a.name) } : {}
  for (const step of ACCOUNT_STEPS.slice(0, ACCOUNT_STEPS.indexOf(done) + 1)) {
    const error = stepError(step, a)
    if (error) return { ok: false, step, error }
    Object.assign(columns, stepColumns(step, a))
  }
  return { ok: true, columns }
}

/** Columns that came with scripts/seller-signup-migration.sql: the rest is saved without them. */
export const SIGNUP_COLUMNS = ['signup_step', 'delivery_days', 'org_type', 'farm_size_range', 'business_proof_type', 'business_proof_no'] as const

/**
 * The optional slide as columns: only what was filled, so Continue with one
 * photo never empties anything. `ownPhoto` says whether a link is a photo this
 * seller uploaded: any other link is dropped.
 */
export function moreColumns(a: SignupAnswers, ownPhoto: (url: string) => boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (ownPhoto(a.photoUrl)) out.photo_url = a.photoUrl
  if (ownPhoto(a.coverUrl)) out.cover_photo_url = a.coverUrl
  const about = a.about.trim()
  if (a.sells === 'collect') {
    if (about) out.how_we_aggregate = about
    const no = line(a.proofNo).toUpperCase()
    const photo = ownPhoto(a.proofUrl)
    if (photo) out.business_cert_url = a.proofUrl
    // A tapped name with nothing behind it is not a proof.
    if (a.proofType && (no || photo)) { out.business_proof_type = a.proofType; out.business_proof_no = no || null }
  } else {
    if (about) out.story_quote = about
    if (a.farmSize && !makesOnly(a)) out.farm_size_range = a.farmSize
  }
  return out
}
/** The only thing Continue can stop for: a number that does not say what it is. */
export function moreError(a: SignupAnswers): Msg | null {
  return a.sells === 'collect' && (a.proofNo.trim() || a.proofUrl) && !a.proofType
    ? { en: 'Tap which proof this is: Udyam, GST, FSSAI or FPO.', te: 'ఇది ఏ పత్రమో ఎంచుకోండి: Udyam, GST, FSSAI లేదా FPO.' }
    : null
}

/** A farmers row as answers, to continue on any phone. */
export function answersFromRow(row: Record<string, unknown>): SignupAnswers {
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
  const charge = row.local_paid_by === 'farmer' ? 0 : row.local_paid_by === 'buyer' ? num(row.local_delivery_charge) : null
  const step = unfinishedStep(row as SignupRow)
  return cleanAnswers({
    sells: row.account_type === 'aggregator' ? 'collect' : 'own',
    orgType: row.org_type, contactPerson: row.contact_person, address: row.farm_address,
    name: row.name, phone: row.phone, village: row.village, district: row.district,
    lat: num(row.lat), lng: num(row.lng), locationName: row.location_name,
    // A new account is stored as "natural" before it is asked: not an answer yet.
    method: step === 'place' ? '' : row.method ?? NO_FARM,
    days: row.delivery_days,
    radiusKm: num(row.local_radius_km) ?? '',
    charge: charge === null ? '' : Math.round(charge),
  })
}
