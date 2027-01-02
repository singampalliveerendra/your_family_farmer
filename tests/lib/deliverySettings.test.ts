import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bodyFromForm, cargoReady, formFromSettings, forModerator, isCargoProfileError, localReady, missingFor,
  settingsFromRow, settingsSummary, validateSettings, EMPTY_SETTINGS, type DeliverySettings,
} from '@/lib/deliverySettings'

// Client card 2026-11-27: cargo services, who pays, the local charge and
// radius are set ONCE on the farmer's profile; each produce only picks
// Local / Cargo / Both.

const FULL: DeliverySettings = { cargoServices: ['VRL Logistics', 'Sri Durga Parcels'], cargoPaidBy: 'buyer', localPaidBy: 'buyer', localCharge: 40, localRadiusKm: 12, cargoMinOrder: null, localMinOrder: null }
const errOf = (r: ReturnType<typeof validateSettings>) => (r.ok ? '' : r.error.en)

describe('validateSettings', () => {
  it('saves a full profile, cleaned', () => {
    const r = validateSettings({ cargo_services: [' VRL  Logistics', 'vrl logistics', 'Sri Durga Parcels'], cargo_paid_by: 'buyer', local_paid_by: 'buyer', local_delivery_charge: '40', local_radius_km: '12' })
    expect(r).toEqual({ ok: true, settings: FULL, columns: {
      cargo_services: ['VRL Logistics', 'Sri Durga Parcels'], cargo_paid_by: 'buyer', local_paid_by: 'buyer', local_delivery_charge: 40, local_radius_km: 12, cargo_min_order: null, local_min_order: null,
    } })
  })
  it('every part is optional: a farmer who never sends by cargo leaves it empty', () => {
    expect(validateSettings({ local_paid_by: 'farmer' })).toMatchObject({ ok: true, settings: { cargoServices: [], cargoPaidBy: null, localPaidBy: 'farmer', localCharge: null } })
    expect(validateSettings({})).toMatchObject({ ok: true, settings: EMPTY_SETTINGS })
  })
  it('farmer pays local: any typed charge is dropped', () => {
    expect(validateSettings({ local_paid_by: 'farmer', local_delivery_charge: '99' })).toMatchObject({ ok: true, settings: { localCharge: null } })
  })
  it('no cargo services: the cargo payer is cleared too', () => {
    expect(validateSettings({ cargo_services: [], cargo_paid_by: 'buyer' })).toMatchObject({ ok: true, settings: { cargoPaidBy: null } })
  })
  it.each([
    [{ cargo_services: ['VRL Logistics'] }, /Who pays for cargo/],
    [{ local_paid_by: 'buyer' }, /Enter the local delivery charge/],
    [{ local_paid_by: 'buyer', local_delivery_charge: '0' }, /above 0/],
    [{ local_radius_km: '0' }, /1 to 500 km/],
    [{ local_radius_km: '9999' }, /1 to 500 km/],
  ])('refuses %o', (body, msg) => {
    const r = validateSettings(body)
    expect(errOf(r)).toMatch(msg)
    if (!r.ok) expect(r.error.te).toMatch(/[ఀ-౿]/)
  })
  it('what existing produce rely on cannot be emptied', () => {
    expect(errOf(validateSettings({ local_paid_by: 'farmer' }, { cargo: true, local: false }))).toMatch(/keep at least one cargo service/)
    expect(errOf(validateSettings({ cargo_services: ['SRMT'], cargo_paid_by: 'buyer' }, { cargo: false, local: true }))).toMatch(/who pays for local delivery/)
  })
})

describe('ready checks', () => {
  it('cargo needs services and a payer; local needs a payer (and a charge if the buyer pays)', () => {
    expect(cargoReady(FULL)).toBe(true)
    expect(cargoReady({ ...FULL, cargoPaidBy: null })).toBe(false)
    expect(localReady(FULL)).toBe(true)
    expect(localReady({ ...FULL, localPaidBy: 'farmer', localCharge: null })).toBe(true)
    expect(localReady({ ...FULL, localCharge: null })).toBe(false)
    expect(localReady(EMPTY_SETTINGS)).toBe(false)
  })
  it('missingFor names what the chosen type still needs', () => {
    expect(missingFor('both', FULL)).toBeNull()
    expect(missingFor('cargo', EMPTY_SETTINGS)?.en).toMatch(/cargo services/)
    expect(missingFor('local', EMPTY_SETTINGS)?.en).toMatch(/local delivery/)
    expect(missingFor('both', { ...FULL, localPaidBy: null })?.en).toMatch(/local delivery/)
  })
})

describe('form ↔ settings ↔ row', () => {
  it('known services ticked, others in the Other box, and back', () => {
    const f = formFromSettings(FULL)
    expect(f).toEqual({ cargoServices: ['VRL Logistics'], otherCargo: 'Sri Durga Parcels', cargoPaidBy: 'buyer', localPaidBy: 'buyer', localCharge: '40', localRadius: '12', cargoMin: '', localMin: '' })
    expect(validateSettings(bodyFromForm(f))).toMatchObject({ ok: true, settings: FULL })
  })
  it('a farmers row → settings', () => {
    expect(settingsFromRow({ cargo_services: ['SRMT'], cargo_paid_by: 'farmer', local_paid_by: null, local_delivery_charge: null, local_radius_km: null }))
      .toEqual({ cargoServices: ['SRMT'], cargoPaidBy: 'farmer', localPaidBy: null, localCharge: null, localRadiusKm: null, cargoMinOrder: null, localMinOrder: null })
    expect(settingsFromRow(null)).toEqual(EMPTY_SETTINGS)
  })
  it('summary lines for the produce form', () => {
    const s = settingsSummary(FULL, (en) => en)
    expect(s.cargo).toBe('VRL Logistics, Sri Durga Parcels · ToPay (buyer pays)')
    expect(s.local).toBe('Within 12 km · ₹40 per order')
    expect(settingsSummary({ ...FULL, localPaidBy: 'farmer', localRadiusKm: null }, (en) => en).local).toBe('Within 25 km · free for the buyer')
    expect(settingsSummary(EMPTY_SETTINGS, (en) => en)).toEqual({ cargo: null, local: null })
  })
  it('moderator wording and the trigger’s error', () => {
    expect(forModerator('Add your cargo services in your profile first (Delivery settings).')).toBe('Add your cargo services in the farmer’s profile first (Delivery settings).')
    expect(isCargoProfileError('CARGO_PROFILE_REQUIRED: add your cargo services in your profile first.')).toBe(true)
    expect(isCargoProfileError('duplicate key')).toBe(false)
  })
})

describe('scripts/delivery-settings-migration.sql', () => {
  const sql = readFileSync(join(process.cwd(), 'scripts/delivery-settings-migration.sql'), 'utf8').replace(/--.*$/gm, '')
  it('adds the five profile columns with their CHECK', () => {
    for (const c of ['cargo_services jsonb', 'cargo_paid_by text', 'local_paid_by text', 'local_delivery_charge numeric', 'local_radius_km integer']) expect(sql).toContain(c)
    expect(sql).toMatch(/farmers_delivery_settings_check/)
  })
  it('allows Both, and Cargo / Both need at least one service', () => {
    expect(sql).toMatch(/courier_type IN \('local', 'cargo', 'both'\)/)
    expect(sql).toMatch(/courier_type IN \('cargo', 'both'\) AND jsonb_array_length\(cargo_services\) >= 1/)
  })
  it('back-fills the profile from existing produce', () => {
    expect(sql).toMatch(/jsonb_agg\(DISTINCT s\.svc/)
    expect(sql).toMatch(/p\.courier_type = 'local'/)
  })
  it('copies the profile onto a produce only when its delivery is saved — never on stock updates', () => {
    expect(sql).toMatch(/BEFORE INSERT OR UPDATE OF courier_type, cargo_services, delivery_paid_by, delivery_charge, delivery_radius_km, delivery_mode/)
    expect(sql).not.toMatch(/OF[^;]*stock_qty[^;]*produce_listings_delivery_from_profile/)
    expect(sql).toMatch(/RAISE EXCEPTION 'CARGO_PROFILE_REQUIRED:/)
  })
  it('re-copies onto every produce when the profile changes', () => {
    expect(sql).toMatch(/AFTER UPDATE OF cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km/)
    expect(sql).toMatch(/UPDATE public\.produce_listings SET courier_type = courier_type/)
  })
  it('definer functions are not callable from the browser', () => {
    for (const fn of ['produce_listings_delivery_from_profile', 'farmers_delivery_settings_sync']) {
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\(\\) FROM PUBLIC, anon, authenticated`))
    }
  })
  it('is mirrored in staging-schema.sql and the prod check', () => {
    const schema = readFileSync(join(process.cwd(), 'scripts/staging-schema.sql'), 'utf8')
    expect(schema).toMatch(/CREATE TRIGGER produce_listings_delivery_profile/)
    expect(schema).toMatch(/CREATE TRIGGER farmers_delivery_settings_sync/)
    expect(schema).toMatch(/courier_type IN \('local', 'cargo', 'both'\)/)
    expect(readFileSync(join(process.cwd(), 'scripts/CHECK-prod-migrations.sql'), 'utf8')).toMatch(/'delivery-settings', 'farmers\.cargo_paid_by'/)
  })
})

// Client card 2026-12-04: an OPTIONAL minimum (₹) for a cargo order.
describe('minimum order for cargo', () => {
  const base = { cargo_services: ['SRMT'], cargo_paid_by: 'buyer' }
  it('blank = no minimum', () => {
    expect(validateSettings({ ...base, cargo_min_order: '' })).toMatchObject({ ok: true, settings: { cargoMinOrder: null }, columns: { cargo_min_order: null } })
    expect(validateSettings(base)).toMatchObject({ ok: true, settings: { cargoMinOrder: null } })
  })
  it('a typed amount is saved', () => {
    expect(validateSettings({ ...base, cargo_min_order: '500' })).toMatchObject({ ok: true, settings: { cargoMinOrder: 500 }, columns: { cargo_min_order: 500 } })
  })
  it('0 or too big → refused', () => {
    expect(errOf(validateSettings({ ...base, cargo_min_order: '0' }))).toMatch(/Minimum order for cargo/)
    expect(errOf(validateSettings({ ...base, cargo_min_order: '100000' }))).toMatch(/Minimum order for cargo/)
  })
  it('no cargo services → the minimum is cleared', () => {
    expect(validateSettings({ cargo_min_order: '500' })).toMatchObject({ ok: true, settings: { cargoMinOrder: null } })
  })
  it('form round trip and summary', () => {
    const s: DeliverySettings = { ...FULL, cargoMinOrder: 500 }
    const f = formFromSettings(s)
    expect(f.cargoMin).toBe('500')
    expect(validateSettings(bodyFromForm(f))).toMatchObject({ ok: true, settings: { cargoMinOrder: 500 } })
    expect(settingsSummary(s, (en) => en).cargo).toContain('min ₹500')
    expect(settingsFromRow({ cargo_services: ['SRMT'], cargo_paid_by: 'buyer', cargo_min_order: 300 }).cargoMinOrder).toBe(300)
  })
  it('the migration copies the minimum onto cargo produce and re-syncs on change', () => {
    const sql = readFileSync(join(process.cwd(), 'scripts/cargo-min-order-migration.sql'), 'utf8')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS cargo_min_order integer')
    expect(sql).toContain('NEW.cargo_min_order := f.cargo_min_order')
    expect(sql).toMatch(/AFTER UPDATE OF cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km, cargo_min_order/)
    expect(readFileSync(join(process.cwd(), 'scripts/staging-schema.sql'), 'utf8')).toContain('farmers_cargo_min_order_check')
  })
})

// Client 2026-12-17: an OPTIONAL minimum (₹) for LOCAL home delivery. Pickup never has one.
describe('minimum order for home delivery', () => {
  const base = { local_paid_by: 'farmer' }
  it('blank = no minimum', () => {
    expect(validateSettings({ ...base, local_min_order: '' })).toMatchObject({ ok: true, settings: { localMinOrder: null }, columns: { local_min_order: null } })
    expect(validateSettings(base)).toMatchObject({ ok: true, settings: { localMinOrder: null } })
  })
  it('a typed amount is saved', () => {
    expect(validateSettings({ ...base, local_min_order: '200' })).toMatchObject({ ok: true, settings: { localMinOrder: 200 }, columns: { local_min_order: 200 } })
  })
  it('0 or too big → refused', () => {
    expect(errOf(validateSettings({ ...base, local_min_order: '0' }))).toMatch(/Minimum order for home delivery/)
    expect(errOf(validateSettings({ ...base, local_min_order: '100000' }))).toMatch(/Minimum order for home delivery/)
  })
  it('no local delivery set → the minimum is cleared', () => {
    expect(validateSettings({ local_min_order: '200' })).toMatchObject({ ok: true, settings: { localMinOrder: null } })
  })
  it('separate from the cargo minimum', () => {
    const r = validateSettings({ cargo_services: ['SRMT'], cargo_paid_by: 'buyer', cargo_min_order: '500', ...base, local_min_order: '200' })
    expect(r).toMatchObject({ ok: true, settings: { cargoMinOrder: 500, localMinOrder: 200 } })
  })
  it('form round trip and summary', () => {
    const s: DeliverySettings = { ...FULL, localMinOrder: 200 }
    const f = formFromSettings(s)
    expect(f.localMin).toBe('200')
    expect(validateSettings(bodyFromForm(f))).toMatchObject({ ok: true, settings: { localMinOrder: 200 } })
    expect(settingsSummary(s, (en) => en).local).toContain('min ₹200')
    expect(settingsSummary(s, (en) => en).cargo).not.toContain('min ₹200')
    expect(settingsFromRow({ local_paid_by: 'farmer', local_min_order: 150 }).localMinOrder).toBe(150)
  })
  it('the migration copies the minimum onto local / both produce and re-syncs on change', () => {
    const sql = readFileSync(join(process.cwd(), 'scripts/local-min-order-migration.sql'), 'utf8')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS local_min_order integer')
    expect(sql).toContain('NEW.local_min_order := f.local_min_order')
    // Keeps the cargo minimum copy from #38.
    expect(sql).toContain('NEW.cargo_min_order := f.cargo_min_order')
    expect(sql).toMatch(/AFTER UPDATE OF cargo_services, cargo_paid_by, local_paid_by, local_delivery_charge, local_radius_km, cargo_min_order, local_min_order/)
    expect(sql).toContain('OLD.local_min_order IS DISTINCT FROM NEW.local_min_order')
    expect(readFileSync(join(process.cwd(), 'scripts/staging-schema.sql'), 'utf8')).toContain('farmers_local_min_order_check')
    expect(readFileSync(join(process.cwd(), 'scripts/CHECK-prod-migrations.sql'), 'utf8')).toMatch(/'local-min-order', 'farmers\.local_min_order'/)
  })
})

describe('delivery days (2027-01-02)', () => {
  const base = { local_paid_by: 'farmer' }
  it('saved with the rest, and read back into the form', () => {
    const r = validateSettings({ ...base, delivery_days: [5, 2, 2] })
    expect(r).toMatchObject({ ok: true, columns: { delivery_days: [2, 5] }, settings: { deliveryDays: [2, 5] } })
    expect(formFromSettings(settingsFromRow({ ...base, delivery_days: [2, 5] })).days).toEqual([2, 5])
    expect(bodyFromForm(formFromSettings({ ...EMPTY_SETTINGS, deliveryDays: [1] })).delivery_days).toEqual([1])
  })
  // USE: an old app version, or a screen without the days, must not wipe them.
  it('not sent = not changed; sent empty = cleared', () => {
    const silent = validateSettings(base)
    expect(silent.ok && 'delivery_days' in silent.columns).toBe(false)
    expect(validateSettings({ ...base, delivery_days: [] })).toMatchObject({ ok: true, columns: { delivery_days: null } })
  })
  it('shown in the summary line', () => {
    expect(settingsSummary({ ...EMPTY_SETTINGS, localPaidBy: 'farmer', deliveryDays: [2, 5] }, (en) => en).local).toMatch(/Tue, Fri/)
  })
})
