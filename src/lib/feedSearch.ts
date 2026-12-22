import { localizeName } from './localizeName'
import { produceNameHaystack } from './produceSearch'
import { translationFor } from './textTranslations'
import type { Language } from './translations'

/* The buyer home's search (owner, 2026-12-22): suggestions are plain words —
 * "Oils", "Coconut oil" — and picking one shows every product of that kind in
 * the list below, instead of opening one product.
 *
 *   - the NAME decides, as the buyer reads it: the farmer's own words plus the
 *     English / Telugu copy, so "Kobbari Noone" is found by "coconut oil"
 *   - "oil", "oils", "noone" and "నూనె" are one word here (KINDS)
 *   - a description only counts when no name matches: incense made with
 *     "essential oils" is not an oil, but it is still there for "essential"
 */

export type FeedSearchable = {
  name?: string | null
  variety?: string | null
  description?: string | null
  translations?: unknown
}

type Kind = {
  en: string
  te: string
  /** Typing any of these means the whole kind. */
  words: string[]
  /** Names that belong to the kind; typed on their own they mean only themselves. */
  members?: string[]
}

const KINDS: Kind[] = [
  { en: 'Oils', te: 'నూనెలు', words: ['oil', 'noone', 'nooni', 'nune', 'నూనె', 'నూనెలు'] },
  { en: 'Ghee', te: 'నెయ్యి', words: ['ghee', 'neyyi', 'నెయ్యి'] },
  { en: 'Honey', te: 'తేనె', words: ['honey', 'thene', 'tene', 'తేనె'] },
  { en: 'Rice', te: 'బియ్యం', words: ['rice', 'biyyam', 'బియ్యం'] },
  { en: 'Millets', te: 'చిరుధాన్యాలు', words: ['millet', 'చిరుధాన్యాలు', 'చిరుధాన్యం'], members: ['korralu', 'arikelu', 'samalu', 'ragulu', 'udalu'] },
  { en: 'Flours', te: 'పిండి', words: ['flour', 'pindi', 'పిండి'], members: ['ata', 'atta'] },
  { en: 'Jaggery', te: 'బెల్లం', words: ['jaggery', 'bellam', 'బెల్లం'] },
  { en: 'Soaps', te: 'సబ్బులు', words: ['soap', 'సబ్బు', 'సబ్బులు'] },
  { en: 'Incense sticks', te: 'అగరబత్తీలు', words: ['incense', 'agarbatti', 'agarbathi', 'అగరబత్తి', 'అగరబత్తీలు'] },
]

/** Lower case, one Unicode form, no invisible joiners (సన్‌ఫ్లవర్). */
const norm = (s: string) => s.normalize('NFC').replace(/[\u200b-\u200d]/g, '').toLowerCase().trim()

/** oils → oil, tomatoes → tomato. Enough for shop words; "gas"/"grass" stay. */
function singular(w: string): string {
  if (w.length <= 3 || !w.endsWith('s') || w.endsWith('ss')) return w
  return w.endsWith('oes') ? w.slice(0, -2) : w.slice(0, -1)
}

const wordsOf = (s: string) => norm(s).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)

type Term = { kind: Kind } | { word: string }

function parseQuery(query: string): Term[] {
  const whole = norm(query)
  const named = KINDS.find((k) => norm(k.en) === whole || norm(k.te) === whole)
  if (named) return [{ kind: named }]
  return wordsOf(query).map((w) => {
    const word = singular(w)
    const kind = KINDS.find((k) => k.words.includes(word))
    return kind ? { kind } : { word }
  })
}

/** A kind needs its whole word ("boiled" is not an oil). A plain word matches
 *  the start of a word, or its inside from 4 letters on (melon → watermelon). */
function hasTerm(words: string[], term: Term): boolean {
  if ('kind' in term) {
    const { words: all, members = [] } = term.kind
    return words.some((w) => all.includes(w) || members.includes(w))
  }
  return words.some((w) => w.startsWith(term.word) || (term.word.length >= 4 && w.includes(term.word)))
}

const SHORT_VARIETY_WORDS = 3
const shortVariety = (p: FeedSearchable) =>
  p.variety && wordsOf(p.variety).length <= SHORT_VARIETY_WORDS ? p.variety : null

/** "No Sugar No Jaggery" is not sugar or jaggery. */
const withoutNo = (s: string | null | undefined) => s?.replace(/\bno\s+\p{L}+/giu, ' ')

/** The words of a product's name in both languages. A short variety ("Sona
 *  Masoori") is part of the name; a long one is a description. */
function nameWords(p: FeedSearchable): string[] {
  const variety = shortVariety(p)
  const name = translationFor(p.translations, 'name', p.name)
  const varietyCopy = variety ? translationFor(p.translations, 'variety', variety) : null
  const text = [produceNameHaystack({ name: withoutNo(p.name), variety: withoutNo(variety) }), withoutNo(name?.en), name?.te, varietyCopy?.en, varietyCopy?.te]
    .filter(Boolean)
    .join(' ')
  return wordsOf(text).map(singular)
}

// Oils that are not for the kitchen, and things merely made with oil.
const NOT_FOOD_OIL = new Set(['hair', 'massage', 'pain', 'lamp', 'diya', 'essential', 'body', 'skin', 'soap', 'balm', 'incense', 'cake'])

/** Is this a cooking oil or ghee, going by its name in either language? */
export function isOilOrGheeName(p: FeedSearchable): boolean {
  const words = nameWords({ name: p.name, translations: p.translations })
  return !words.some((w) => NOT_FOOD_OIL.has(w))
    && KINDS.some((k) => (k.en === 'Oils' || k.en === 'Ghee') && hasTerm(words, { kind: k }))
}

/** The products for a search, in the order given. Names first; only when no
 *  name matches, the long variety and the description too. */
export function searchFeed<T extends FeedSearchable>(items: T[], query: string): T[] {
  const terms = parseQuery(query)
  if (terms.length === 0) return items
  const byName = items.filter((p) => { const w = nameWords(p); return terms.every((t) => hasTerm(w, t)) })
  if (byName.length > 0) return byName
  return items.filter((p) => {
    const w = [...nameWords(p), ...wordsOf([p.name, p.variety, p.description].filter(Boolean).join(' ')).map(singular)]
    return terms.every((t) => hasTerm(w, t))
  })
}

/** Shortest query that opens the suggestion list. */
export const SUGGEST_MIN_CHARS = 2

/** "Hand rolled Neem Incense (Pack of 10 sticks)." → "Hand rolled Neem Incense",
 *  "Dark Forest Honey 500g" → "Dark Forest Honey". */
const shortLabel = (s: string) => s
  .split(/\s*\(|\s*[-–]\s+|[,.]\s/)[0]
  .replace(/\s+\d+\s*(g|gm|gms|kg|ml|l|nos|గ్రా)\.?$/iu, '')
  .replace(/[\s.,]+$/, '')

/**
 * The words to suggest while typing: the kind first when it has two or more
 * products ("Oils"), then product names, each once. "Edible coconut oil" and
 * "Cold-pressed coconut oil" are both under "Coconut oil", so only that shows.
 */
export function suggestSearches(items: FeedSearchable[], query: string, lang: Language, max = 6): string[] {
  const q = norm(query)
  const terms = parseQuery(query)
  if (q.length < SUGGEST_MIN_CHARS || terms.length === 0) return []

  const indexed = items.map((p) => ({ p, words: nameWords(p) }))
  const kinds = KINDS
    .filter((k) => [k.en, k.te, ...k.words].some((w) => norm(w).startsWith(q)))
    .filter((k) => indexed.filter((i) => hasTerm(i.words, { kind: k })).length >= 2)
    .map((k) => (lang === 'te' ? k.te : k.en))

  const labels: { label: string; words: string[]; rank: number }[] = []
  for (const { p, words } of indexed) {
    if (!terms.every((t) => hasTerm(words, t))) continue
    const name = shortLabel(localizeName(p.name, lang, p.translations))
    const variety = shortVariety(p)
    const matches = (s: string) => { const w = wordsOf(s).map(singular); return terms.every((t) => hasTerm(w, t)) }
    // Found by its variety only ("sona") → suggest the variety.
    const varietyText = variety ? shortLabel(localizeName(variety, lang, p.translations, 'variety')) : ''
    const label = !matches(name) && varietyText && matches(varietyText) ? varietyText : name
    const labelWords = wordsOf(label).map(singular)
    if (labelWords.length === 0) continue
    labels.push({ label, words: labelWords, rank: norm(label).startsWith(q) ? 0 : labelWords.some((w) => w.startsWith(singular(q))) ? 1 : 2 })
  }

  const seen = new Set(kinds.map((k) => wordsOf(k).map(singular).join(' ')))
  const names = labels
    .filter((a) => {
      const key = a.words.join(' ')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .filter((a, _, all) => !all.some((b) => b !== a && b.words.length < a.words.length && b.words.every((w) => a.words.includes(w))))
    .sort((a, b) => a.rank - b.rank)
    .map((a) => a.label)
  return [...kinds, ...names].slice(0, max)
}
