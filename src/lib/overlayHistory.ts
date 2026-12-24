/** Pure rule for useBackToClose: after a Back, is overlay `id`'s history step gone?
 *  Steps are numbered in opening order, so any state below `id` (or none) means
 *  Back went past this overlay's step. */
export function overlayStepGone(state: unknown, id: number): boolean {
  const top = (state as { yffOverlay?: unknown } | null)?.yffOverlay
  return typeof top !== 'number' || top < id
}

/** The number for the next overlay: above every one this page opened AND above
 *  the one left in the history when the page reloaded with a sheet open (Android
 *  does that behind the camera). Counting from 1 again made Back stop closing. */
export function nextOverlayId(last: number, state: unknown): number {
  const top = (state as { yffOverlay?: unknown } | null)?.yffOverlay
  return Math.max(last, typeof top === 'number' ? top : 0) + 1
}
