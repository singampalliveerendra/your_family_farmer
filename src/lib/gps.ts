/* The phone's position, as exact as it can give (2026-12-26). The first answer
 * is often the mobile tower's, a kilometre or more out, and gets better over a
 * few seconds — so wait for a good one, but never keep the person waiting. */

export type GpsFix = { lat: number; lng: number; accuracy: number }
export type GpsError = 'unsupported' | 'denied' | 'failed'

export const GOOD_ACCURACY_M = 30
/** Worse than this and we ask the person to check the pin. */
export const WEAK_ACCURACY_M = 100
const SETTLE_MS = 8000
const GIVE_UP_MS = 20000

export function locate(geo: Geolocation | undefined = typeof navigator === 'undefined' ? undefined : navigator.geolocation):
  Promise<{ ok: true; fix: GpsFix } | { ok: false; error: GpsError }> {
  if (!geo) return Promise.resolve({ ok: false, error: 'unsupported' })
  return new Promise((resolve) => {
    let best: GpsFix | null = null
    let done = false
    let watch: number | null = null
    let settle: ReturnType<typeof setTimeout> | null = null
    const finish = (error: GpsError = 'failed') => {
      if (done) return
      done = true
      if (watch !== null) geo.clearWatch(watch)
      if (settle) clearTimeout(settle)
      clearTimeout(giveUp)
      resolve(best ? { ok: true, fix: best } : { ok: false, error })
    }
    const giveUp = setTimeout(() => finish(), GIVE_UP_MS)
    watch = geo.watchPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords
        if (!best || accuracy < best.accuracy) best = { lat, lng, accuracy }
        if (best.accuracy <= GOOD_ACCURACY_M) finish()
        else settle ??= setTimeout(() => finish(), SETTLE_MS)
      },
      (err) => {
        // 1 = permission denied. Anything else may still recover while watching.
        if (err.code === 1) finish('denied')
        else if (best) finish()
      },
      { enableHighAccuracy: true, timeout: GIVE_UP_MS, maximumAge: 0 },
    )
    // A fix can arrive before watchPosition returns its id.
    if (done) geo.clearWatch(watch)
  })
}
