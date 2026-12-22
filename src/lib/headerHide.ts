/* The buyer home's header scrolls away with the page and comes back when the
 * buyer scrolls up a little (owner, 2026-12-22), so the harvests get the whole
 * screen. Pure: GlobalNav feeds it scroll positions. */

export type HeaderScroll = {
  hidden: boolean
  /** Where the current up / down movement started. */
  turnY: number
  lastY: number
}

/** Small jitters of the thumb must not flip the header. */
export const HIDE_AFTER_PX = 12
export const SHOW_AFTER_PX = 24

export const HEADER_AT_TOP: HeaderScroll = { hidden: false, turnY: 0, lastY: 0 }

export function nextHeaderScroll(prev: HeaderScroll, y: number, headerHeight: number, maxY = Infinity): HeaderScroll {
  // iPhones bounce past both ends; that is not the buyer scrolling.
  const at = Math.max(0, Math.min(y, maxY))
  // Never hidden while its own place at the top of the page is on screen.
  if (at <= headerHeight) return { hidden: false, turnY: at, lastY: at }
  // A change of direction starts a new movement from the last position.
  const turned = (at > prev.lastY && prev.lastY < prev.turnY) || (at < prev.lastY && prev.lastY > prev.turnY)
  const turnY = turned ? prev.lastY : prev.turnY
  const moved = at - turnY
  const hidden = moved > HIDE_AFTER_PX ? true : moved < -SHOW_AFTER_PX ? false : prev.hidden
  return { hidden, turnY, lastY: at }
}
