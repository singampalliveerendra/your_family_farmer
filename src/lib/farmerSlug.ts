/* A farmer's page link: /farmer/<slug>. Built from the name plus a short random
 * tail, never from the phone: until 2026-12-24 sign-up made "f-<phone>-x1y2",
 * which published numbers the app hides everywhere else. */

const PHONE_IN_SLUG = /[6-9]\d{9}/

export const slugHasPhone = (slug: string | null | undefined): boolean => PHONE_IN_SLUG.test(slug ?? '')

/** "Ramu Rao" → "ramu-rao". A name with no Latin letters gives "farmer". */
export function slugBase(name: string | null | undefined): string {
  return (name ?? '')
    .toLowerCase()
    // A number typed into the name must not end up in the link either.
    .replace(/\d[\d\s-]{6,}/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '') || 'farmer'
}

const TAIL = 'abcdefghjkmnpqrstuvwxyz23456789'

export function newFarmerSlug(name: string | null | undefined): string {
  let tail = ''
  for (let i = 0; i < 5; i++) tail += TAIL[Math.floor(Math.random() * TAIL.length)]
  return `${slugBase(name)}-${tail}`
}
