/* The phone's position, as exact as it can give (2026-12-26). The first answer
 * is often the mobile tower's, a kilometre or more out, and gets better over a
 * few seconds — so wait for a good one, but never keep the person waiting. */

export type GpsFix = { lat: number; lng: number; accuracy: number }
export type GpsError = 'unsupported' | 'denied' | 'failed'

export const GOOD_ACCURACY_M = 30
/** Worse than this and we ask the person to check the pin. */
export const WEAK_ACCURACY_M = 100
const GIVE_UP_MS = 20000

/** How exact is enough, by the time since the first answer: [ms, metres].
 *  exact: a farm's pin. quick: only the buyer's village, to list farmers near
 *  them (owner, 2027-01-01: "taking too much time, around 10 sec"). Indoors a
 *  phone rarely gets to 30 m, so the shop waited the full 8 s almost always. */
const ENOUGH = {
  exact: [[0, GOOD_ACCURACY_M], [8000, Infinity]],
  quick: [[0, 150], [1500, 1000], [4000, Infinity]],
} as const
/** quick may reuse a position the phone found in the last two minutes. */
const MAX_AGE_MS = { exact: 0, quick: 120_000 } as const

export function locate(
  geo: Geolocation | undefined = typeof navigator === 'undefined' ? undefined : navigator.geolocation,
  mode: keyof typeof ENOUGH = 'exact',
): Promise<{ ok: true; fix: GpsFix } | { ok: false; error: GpsError }> {
  if (!geo) return Promise.resolve({ ok: false, error: 'unsupported' })
  return new Promise((resolve) => {
    let best: GpsFix | null = null
    let done = false
    let watch: number | null = null
    let enough = 0
    let timers: Array<ReturnType<typeof setTimeout>> | null = null
    const finish = (error: GpsError = 'failed') => {
      if (done) return
      done = true
      if (watch !== null) geo.clearWatch(watch)
      timers?.forEach(clearTimeout)
      clearTimeout(giveUp)
      resolve(best ? { ok: true, fix: best } : { ok: false, error })
    }
    const giveUp = setTimeout(() => finish(), GIVE_UP_MS)
    const check = () => { if (best && best.accuracy <= enough) finish() }
    watch = geo.watchPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords
        if (!best || accuracy < best.accuracy) best = { lat, lng, accuracy }
        if (!timers) {
          enough = ENOUGH[mode][0][1]
          timers = ENOUGH[mode].slice(1).map(([ms, metres]) => setTimeout(() => { enough = metres; check() }, ms))
        }
        check()
      },
      (err) => {
        // 1 = permission denied. Anything else may still recover while watching.
        if (err.code === 1) finish('denied')
        else if (best) finish()
      },
      { enableHighAccuracy: true, timeout: GIVE_UP_MS, maximumAge: MAX_AGE_MS[mode] },
    )
    // A fix can arrive before watchPosition returns its id.
    if (done) geo.clearWatch(watch)
  })
}
