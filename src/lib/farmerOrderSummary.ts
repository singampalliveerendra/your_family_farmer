/* The farmer dashboard's money tiles: approved orders in the last 7 days, and
 * approved orders since the start of this month. These used to be two queries
 * over the same approved orders, overlapping almost entirely. Now one query
 * reads back to whichever start is earlier and the two lists are cut here. */

export type ApprovedRow = { id: string; total_price: number | null; created_at: string }

/** The earlier of the two starts: one read that covers both windows. */
export function approvedSince(weekAgo: string, monthStart: string): string {
  return Date.parse(weekAgo) <= Date.parse(monthStart) ? weekAgo : monthStart
}

/** Cut the one list into the week's and the month's, as `created_at >= start`. */
export function splitApproved(rows: ApprovedRow[], weekAgo: string, monthStart: string): {
  weekOrders: ApprovedRow[]
  monthOrders: ApprovedRow[]
} {
  const week = Date.parse(weekAgo)
  const month = Date.parse(monthStart)
  const at = (r: ApprovedRow) => Date.parse(r.created_at)
  return {
    weekOrders: rows.filter((r) => at(r) >= week),
    monthOrders: rows.filter((r) => at(r) >= month),
  }
}
