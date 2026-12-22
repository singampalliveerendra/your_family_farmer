import type { Reachability } from '@/lib/retailReach'

/* The buyer feed's location switch: Fresh from farms · All products (owner,
 * 2026-12-22, replacing Fresh from farms · Remote · Both).
 *
 *   local — everything that can reach the buyer, NEARBY FARMS FIRST; the rest
 *           follows under "From other farmers", so a town with few or no local
 *           farmers never ends in an empty screen
 *   all   — the same produce in one list, near and far together
 *
 * "Nearby" = the buyer is inside the farmer's local radius (the radius set on
 * the produce, 25 km when not set).
 *
 * Produce that cannot reach the buyer is hidden in both (since 2026-12-15: a
 * Vizag buyer does not see Tadepalligudem pickup-only harvest). A farm with no
 * known point stays — we can't tell, so don't hide.
 *
 * Without a buyer location nothing can be decided (reach kind 'unknown'), so
 * the feed shows everything as one list. Pure — the feed and the tests use it. */

export type FeedLocationFilter = 'local' | 'all'
export const FEED_LOCATION_FILTERS: FeedLocationFilter[] = ['local', 'all']
export const DEFAULT_FEED_LOCATION_FILTER: FeedLocationFilter = 'local'

export const FEED_LOCATION_LABELS: Record<FeedLocationFilter, { en: string; te: string }> = {
  local: { en: 'Fresh from farms', te: 'పొలం నుండి తాజా' },
  all: { en: 'All products', te: 'అన్ని ఉత్పత్తులు' },
}

/** Can this produce reach the buyer (or can't we tell)? The rest is hidden. */
export function reachesBuyer(reach: Pick<Reachability, 'kind' | 'distKm'>): boolean {
  return reach.kind !== 'out_of_range' || reach.distKm === null
}

/** Goes in the first group of Fresh from farms. No buyer location → everything
 *  does, so the list is not split on a guess. */
export function isNearby(reach: Pick<Reachability, 'kind'>): boolean {
  return reach.kind === 'local' || reach.kind === 'unknown'
}

/* The buyer's choice sticks until they close the app (client 2026-11-13):
 * kept in sessionStorage, which the browser clears when the tab / installed
 * app is closed — so a fresh open starts on Local again. Storage can be
 * blocked (private mode, previews), so every read and write is guarded. */
export const FEED_LOCATION_STORAGE_KEY = 'yff_feed_location_filter'

/** A stored value (or junk / nothing) → a valid filter; anything else is the
 *  default. 'far' is the old Remote pick, whose produce is now in All products. */
export function parseFeedLocationFilter(raw: unknown): FeedLocationFilter {
  if (raw === 'far') return 'all'
  return raw === 'local' || raw === 'all' ? raw : DEFAULT_FEED_LOCATION_FILTER
}

export function loadFeedLocationFilter(storage: Pick<Storage, 'getItem'> | null | undefined): FeedLocationFilter {
  try {
    return parseFeedLocationFilter(storage?.getItem(FEED_LOCATION_STORAGE_KEY))
  } catch {
    return DEFAULT_FEED_LOCATION_FILTER
  }
}

export function saveFeedLocationFilter(storage: Pick<Storage, 'setItem'> | null | undefined, f: FeedLocationFilter): void {
  try {
    storage?.setItem(FEED_LOCATION_STORAGE_KEY, f)
  } catch {
    /* storage blocked — the choice just lasts for this page */
  }
}

/** The browser's sessionStorage, or null where it is missing or blocked (the getter itself can throw). */
export function sessionStore(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}
