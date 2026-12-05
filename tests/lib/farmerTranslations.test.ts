import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  fillFarmerTranslations,
  resetSweepClock,
  sweepFarmers,
  sweepListings,
  type ListingStore,
} from '@/lib/listingTranslate'
import { TRANSLATION_VERSION, localizeText, localizeWithCopy, pendingFields, FARMER_TRANSLATED_FIELDS } from '@/lib/textTranslations'
import { touchesFarmerText } from '@/lib/translateAfterSave'
import { SELLER_PROFILE_COLUMNS } from '@/lib/sellerWriteRules'

// English + Telugu copies of the farmer's story and "How we aggregate"
// (2026-12-05): the farm page and the Farmers tab no longer show an English
// reader the Telugu a farmer typed, or the other way round.

const STORY_TE = 'మేము ఆవు పేడ, జీవామృతం మాత్రమే వాడతాము'
const STORY_EN = 'We use only cow dung and Jeevamrutham'

type Row = Record<string, unknown> & { id: string }
function memoryStore(rows: Row[]) {
  const writes: Array<{ id: string; translations: Record<string, unknown> }> = []
  const store: ListingStore = {
    async read(ids) { return rows.filter((r) => ids.includes(r.id)).map((r) => ({ ...r })) },
    async write(id, translations) {
      writes.push({ id, translations: translations as Record<string, unknown> })
      const r = rows.find((x) => x.id === id)
      if (r) r.translations = translations
    },
  }
  return { store, writes }
}

describe('showing the farmer’s story', () => {
  const tr = { story_quote: { of: STORY_TE, en: STORY_EN, te: STORY_TE, v: TRANSLATION_VERSION } }

  it('English reader sees the English copy; Telugu reader the farmer’s own words', () => {
    expect(localizeText(STORY_TE, 'en', tr, 'story_quote')).toBe(STORY_EN)
    expect(localizeText(STORY_TE, 'te', tr, 'story_quote')).toBe(STORY_TE)
  })

  it('after the farmer edits the story, the old copy is not shown', () => {
    expect(localizeText('కొత్త కథ', 'en', tr, 'story_quote')).toBe('కొత్త కథ')
  })

  it('no copy yet → the story as typed, never hidden', () => {
    expect(localizeText(STORY_TE, 'en', null, 'story_quote')).toBe(STORY_TE)
  })

  it('the Farmers tab copy works the same way', () => {
    expect(localizeWithCopy('We collect from 20 farms', 'te', { en: 'We collect from 20 farms', te: 'మేము 20 పొలాల నుండి సేకరిస్తాము' })).toBe('మేము 20 పొలాల నుండి సేకరిస్తాము')
    expect(localizeWithCopy('We collect', 'te', null)).toBe('We collect')
    expect(localizeWithCopy(STORY_TE, 'te', { en: STORY_EN, te: 'other' })).toBe(STORY_TE)
    expect(localizeWithCopy('', 'en', { en: 'x', te: 'y' })).toBe('')
  })
})

describe('fillFarmerTranslations', () => {
  it('translates the story and "How we aggregate" in one request', async () => {
    const { store, writes } = memoryStore([{ id: 'f1', story_quote: STORY_TE, how_we_aggregate: 'We collect from 20 farms', translations: null }])
    const translate = vi.fn(async () => ({
      ok: true as const,
      out: new Map([
        ['0.story_quote', { en: STORY_EN, te: STORY_TE }],
        ['0.how_we_aggregate', { en: 'We collect from 20 farms', te: 'మేము 20 పొలాల నుండి సేకరిస్తాము' }],
      ]),
    }))
    expect(await fillFarmerTranslations(store, ['f1'], translate)).toEqual({ translated: 1, pending: 0 })
    expect(translate).toHaveBeenCalledTimes(1)
    expect(writes[0].translations).toEqual({
      story_quote: { of: STORY_TE, en: STORY_EN, te: STORY_TE, v: TRANSLATION_VERSION },
      how_we_aggregate: { of: 'We collect from 20 farms', en: 'We collect from 20 farms', te: 'మేము 20 పొలాల నుండి సేకరిస్తాము', v: TRANSLATION_VERSION },
    })
  })

  it('only the farmer fields are sent — never name / village', async () => {
    const { store } = memoryStore([{ id: 'f1', name: 'రవి', story_quote: STORY_TE, translations: null }])
    const translate = vi.fn(async () => ({ ok: true as const, out: new Map() }))
    await fillFarmerTranslations(store, ['f1'], translate)
    expect(translate).toHaveBeenCalledWith([{ k: '0.story_quote', text: STORY_TE }])
  })

  it('a story edited while Gemini was working is not overwritten with the old copy', async () => {
    const rows: Row[] = [{ id: 'f1', story_quote: STORY_TE, translations: null }]
    const { store, writes } = memoryStore(rows)
    const translate = async () => {
      rows[0].story_quote = 'కొత్త కథ'
      return { ok: true as const, out: new Map([['0.story_quote', { en: STORY_EN, te: STORY_TE }]]) }
    }
    expect(await fillFarmerTranslations(store, ['f1'], translate)).toEqual({ translated: 0, pending: 1 })
    expect(writes).toHaveLength(0)
  })

  it('nothing to do → no request', async () => {
    const { store } = memoryStore([{ id: 'f1', story_quote: '', how_we_aggregate: null, translations: null }])
    const translate = vi.fn()
    expect(await fillFarmerTranslations(store, ['f1'], translate)).toEqual({ translated: 0, pending: 0 })
    expect(translate).not.toHaveBeenCalled()
  })
})

describe('sweepFarmers — the backfill after the Farmers tab', () => {
  beforeEach(() => resetSweepClock())
  const rows = [{ id: 'f1', story_quote: STORY_TE, translations: null }]

  it('runs at most every few minutes', async () => {
    const fill = vi.fn(async () => ({ translated: 1, pending: 0 }))
    const { store } = memoryStore([])
    expect(await sweepFarmers(rows, store, 1_000, fill)).toEqual({ translated: 1, pending: 0 })
    expect(await sweepFarmers(rows, store, 2_000, fill)).toBeNull()
    expect(fill).toHaveBeenCalledWith(store, ['f1'])
  })

  it('has its own clock: a farmer sweep does not stop the produce sweep', async () => {
    const fill = vi.fn(async () => ({ translated: 1, pending: 0 }))
    const { store } = memoryStore([])
    await sweepFarmers(rows, store, 1_000, fill)
    expect(await sweepListings([{ id: 'p1', name: 'కందిపప్పు', translations: null }], store, 2_000, fill)).not.toBeNull()
  })

  it('does nothing before the migration (no translations column read)', async () => {
    const fill = vi.fn()
    expect(await sweepFarmers([{ id: 'f1', story_quote: STORY_TE }], memoryStore([]).store, 0, fill)).toBeNull()
    expect(fill).not.toHaveBeenCalled()
  })
})

describe('wiring', () => {
  it('a profile save of the story or "How we aggregate" starts a translation; other saves do not', () => {
    expect(touchesFarmerText({ story_quote: 'x' })).toBe(true)
    expect(touchesFarmerText({ how_we_aggregate: 'x' })).toBe(true)
    expect(touchesFarmerText({ village: 'x' })).toBe(false)
    expect(touchesFarmerText(null)).toBe(false)
  })

  it('sellers cannot write the copies themselves (only the server fills them)', () => {
    expect(SELLER_PROFILE_COLUMNS).not.toContain('translations')
    expect(SELLER_PROFILE_COLUMNS).not.toContain('story_quote_te')
  })

  it('pendingFields reads only the farmer fields asked for', () => {
    expect(pendingFields({ story_quote: STORY_TE, name: 'x' }, FARMER_TRANSLATED_FIELDS)).toEqual(['story_quote'])
  })

  it('the migration adds the column, readable by the public page, writable by no one but the server', () => {
    const sql = readFileSync(join(process.cwd(), 'scripts/farmer-translations-migration.sql'), 'utf8')
    expect(sql).toContain('ALTER TABLE public.farmers\n  ADD COLUMN IF NOT EXISTS translations jsonb')
    expect(sql).toContain('GRANT SELECT (translations) ON public.farmers TO anon, authenticated')
    expect(sql).not.toMatch(/GRANT\s+UPDATE/i)
    expect(readFileSync(join(process.cwd(), 'scripts/staging-schema.sql'), 'utf8')).toContain('GRANT SELECT (translations) ON public.farmers')
  })
})
