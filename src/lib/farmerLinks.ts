import { linkHost, normalizeUrl } from '@/lib/links'

// The farmer's own channels, as shown on their public profile.
//
// Three fixed boxes (Facebook, Instagram, YouTube — the farmers.*_url columns)
// plus any number of extra links the farmer adds with "+ Add another link"
// (a WhatsApp group, a Telegram channel, a website…), stored as a small JSON
// list in farmers.other_links (scripts/farmer-other-links-migration.sql).
//
// Every href goes through normalizeUrl: scheme added when missing, anything
// that is not http(s) — `javascript:` in particular — dropped. These strings
// come from a text box and end up as links on a public page.

/** One extra link the farmer added. `label` may be empty: the site name is shown then. */
export type OtherLink = { label: string; url: string }

/** Enough for a WhatsApp group, a Telegram channel and a website or two, without a wall of links. */
export const MAX_OTHER_LINKS = 5
export const MAX_LINK_LABEL = 30
export const MAX_LINK_URL = 300

/**
 * Cleans what arrives from the form (or the database) into a safe list:
 * an array of {label, url}; label trimmed and cut to MAX_LINK_LABEL; url
 * normalised; rows without a usable url dropped; duplicates of the same url
 * dropped; at most MAX_OTHER_LINKS. Anything else (null, a string, an
 * object) becomes an empty list — never throws.
 */
export function cleanOtherLinks(raw: unknown): OtherLink[] {
  if (!Array.isArray(raw)) return []
  const out: OtherLink[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (out.length >= MAX_OTHER_LINKS) break
    if (typeof item !== 'object' || item === null) continue
    const { label, url } = item as { label?: unknown; url?: unknown }
    if (typeof url !== 'string' || url.trim().length > MAX_LINK_URL) continue
    const href = normalizeUrl(url)
    if (!href || seen.has(href)) continue
    seen.add(href)
    out.push({ label: typeof label === 'string' ? label.trim().slice(0, MAX_LINK_LABEL) : '', url: href })
  }
  return out
}

export type LinkKind = 'facebook' | 'instagram' | 'youtube' | 'whatsapp' | 'telegram' | 'x' | 'website'

const HOST_KINDS: Array<[RegExp, LinkKind]> = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|fb\.watch)$/, 'facebook'],
  [/(^|\.)(instagram\.com|instagr\.am)$/, 'instagram'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(t\.me|telegram\.me|telegram\.org)$/, 'telegram'],
  [/(^|\.)(x\.com|twitter\.com)$/, 'x'],
]

/** Which service a link points to, from its domain — decides the tile's colour and icon. */
export function linkKind(raw: string | null | undefined): LinkKind {
  const host = linkHost(raw)
  if (!host) return 'website'
  for (const [re, kind] of HOST_KINDS) if (re.test(host)) return kind
  return 'website'
}

const KIND_NAMES: Record<LinkKind, { en: string; te: string }> = {
  facebook: { en: 'Facebook', te: 'ఫేస్‌బుక్' },
  instagram: { en: 'Instagram', te: 'ఇన్‌స్టాగ్రామ్' },
  youtube: { en: 'YouTube', te: 'యూట్యూబ్' },
  whatsapp: { en: 'WhatsApp', te: 'వాట్సాప్' },
  telegram: { en: 'Telegram', te: 'టెలిగ్రామ్' },
  x: { en: 'X (Twitter)', te: 'X (ట్విట్టర్)' },
  website: { en: 'Website', te: 'వెబ్‌సైట్' },
}

/** Short call to action under the tile's title (the colour and icon already name the service). */
const KIND_ACTIONS: Record<LinkKind, { en: string; te: string }> = {
  facebook: { en: 'Follow', te: 'ఫాలో అవ్వండి' },
  instagram: { en: 'Follow', te: 'ఫాలో అవ్వండి' },
  youtube: { en: 'Watch', te: 'చూడండి' },
  whatsapp: { en: 'Join', te: 'చేరండి' },
  telegram: { en: 'Join', te: 'చేరండి' },
  x: { en: 'Follow', te: 'ఫాలో అవ్వండి' },
  website: { en: 'Visit', te: 'చూడండి' },
}

export type ProfileLink = {
  kind: LinkKind
  /** Bold title on the tile: the farmer's label, else the service name. */
  title: { en: string; te: string }
  /** Smaller line: a call to action, or the site name for a plain website. */
  action: { en: string; te: string }
  href: string
}

type ChannelColumns = {
  facebook_url?: string | null
  instagram_url?: string | null
  youtube_url?: string | null
}

/**
 * Everything to show on the profile, in order: Facebook, Instagram, YouTube
 * (only those filled in), then the extra links as the farmer listed them.
 * A link already given in a fixed box is not repeated.
 */
export function profileLinks(farmer: ChannelColumns, otherLinks: unknown): ProfileLink[] {
  const out: ProfileLink[] = []
  const seen = new Set<string>()
  const fixed: Array<[LinkKind, string | null | undefined]> = [
    ['facebook', farmer.facebook_url],
    ['instagram', farmer.instagram_url],
    ['youtube', farmer.youtube_url],
  ]
  for (const [kind, raw] of fixed) {
    const href = normalizeUrl(raw)
    if (!href || seen.has(href)) continue
    seen.add(href)
    out.push({ kind, title: KIND_NAMES[kind], action: KIND_ACTIONS[kind], href })
  }
  for (const link of cleanOtherLinks(otherLinks)) {
    if (seen.has(link.url)) continue
    seen.add(link.url)
    const kind = linkKind(link.url)
    const host = linkHost(link.url) ?? ''
    out.push({
      kind,
      title: link.label ? { en: link.label, te: link.label } : KIND_NAMES[kind],
      action: kind === 'website' ? { en: host, te: host } : KIND_ACTIONS[kind],
      href: link.url,
    })
  }
  return out
}
