/* The weekdays a seller delivers on (owner, 2026-12-31): farmers do not go out
 * every day, they take the whole week's orders on two or three days. Stored as
 * farmers.delivery_days, 0 = Sunday … 6 = Saturday — the same numbers as
 * Date.getDay(). Empty / null = not told yet. */

/** In the order they are shown: the week starts on Monday here. */
export const WEEK_DAYS = [
  { n: 1, en: 'Mon', te: 'సోమ' },
  { n: 2, en: 'Tue', te: 'మంగళ' },
  { n: 3, en: 'Wed', te: 'బుధ' },
  { n: 4, en: 'Thu', te: 'గురు' },
  { n: 5, en: 'Fri', te: 'శుక్ర' },
  { n: 6, en: 'Sat', te: 'శని' },
  { n: 0, en: 'Sun', te: 'ఆది' },
] as const

/** Clean days, Monday first, no repeats. Anything that is not a weekday is dropped. */
export function parseDeliveryDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const given = new Set(raw.filter((d) => typeof d === 'number' || typeof d === 'string').map((d) => (d === '' ? NaN : Number(d))))
  return WEEK_DAYS.filter((d) => given.has(d.n)).map((d) => d.n)
}

export const toggleDay = (days: number[], n: number): number[] =>
  parseDeliveryDays(days.includes(n) ? days.filter((d) => d !== n) : [...days, n])

/** All seven: the seller goes out every day. */
export const isEveryDay = (days: number[]): boolean => parseDeliveryDays(days).length === WEEK_DAYS.length

/** The "All" button: every day, or none again when every day was already picked. */
export const toggleAllDays = (days: number[]): number[] => (isEveryDay(days) ? [] : WEEK_DAYS.map((d) => d.n))

/** "Tue, Fri", or "Every day" */
export function formatDeliveryDays(days: number[], L: (en: string, te: string) => string): string {
  if (isEveryDay(days)) return L('Every day', 'ప్రతి రోజు')
  return WEEK_DAYS.filter((d) => days.includes(d.n)).map((d) => L(d.en, d.te)).join(', ')
}
