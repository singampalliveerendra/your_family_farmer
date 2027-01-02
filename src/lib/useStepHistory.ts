'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/* A form of screens where the phone's Back goes to the previous screen, still
 * filled, instead of leaving the form (owner, 2026-12-31: details were lost).
 *
 * Every screen owns one history step on the same URL, so the page itself never
 * reloads. The router's own state is kept, as in useBackToClose, and overlays
 * opened on a screen (the map) stack on top of it. */

/** alone: close() left this entry, with none of the form's screens behind it. */
type Tag = { form: string; step: string; alone?: boolean }

/** The screen a history entry belongs to; null = not one of ours. */
export function stepOfState<S extends string>(state: unknown, form: string, steps: readonly S[]): S | null {
  const tag = (state as { yffStep?: Tag } | null)?.yffStep
  return tag?.form === form && (steps as readonly string[]).includes(tag.step) ? (tag.step as S) : null
}

/** How many of the form's screens lie behind this entry. */
export function stepsBehind<S extends string>(state: unknown, form: string, steps: readonly S[]): number {
  const here = stepOfState(state, form, steps)
  return here === null || (state as { yffStep?: Tag }).yffStep?.alone ? 0 : steps.indexOf(here)
}

export function slideDirection<S extends string>(steps: readonly S[], from: S, to: S): 'fwd' | 'back' {
  return steps.indexOf(to) >= steps.indexOf(from) ? 'fwd' : 'back'
}

export function useStepHistory<S extends string>(form: string, steps: readonly S[]) {
  const [at, setAt] = useState<{ step: S; dir: 'fwd' | 'back' }>({ step: steps[0], dir: 'fwd' })
  const show = useCallback((to: S) => setAt((cur) => (cur.step === to ? cur : { step: to, dir: slideDirection(steps, cur.step, to) })), [steps])

  const tagged = useCallback((step: S, alone = false) => ({ ...(window.history.state ?? {}), yffStep: { form, step, ...(alone ? { alone } : {}) } satisfies Tag }), [form])

  // The closing screen, waiting for the browser to rewind to the form's first entry.
  const closing = useRef<S | null>(null)
  useEffect(() => {
    const onPop = () => {
      const last = closing.current
      if (last) {
        closing.current = null
        window.history.replaceState(tagged(last, true), '')
        show(last)
        return
      }
      show(stepOfState(window.history.state, form, steps) ?? steps[0])
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [form, steps, show, tagged])

  /** Next: one step forward in the phone's history too. */
  const go = useCallback((to: S) => {
    window.history.pushState(tagged(to), '')
    show(to)
  }, [show, tagged])

  /** Jump to any screen (continuing a saved form, starting again), with the earlier ones behind it. */
  const open = useCallback((to: S) => {
    const here = stepOfState(window.history.state, form, steps)
    if (here === to) { show(to); return }
    const at = stepsBehind(window.history.state, form, steps)
    const want = steps.indexOf(to)
    if (want < at) { window.history.go(want - at); return } // onPop shows it
    if (at === 0) window.history.replaceState(tagged(steps[0]), '')
    for (const s of steps.slice(at + 1, want + 1)) window.history.pushState(tagged(s), '')
    show(to)
  }, [form, steps, show, tagged])

  /** The form is done: show its closing screen with none of the form's screens
   *  behind it, so the phone's Back does not lead into a finished form. */
  const close = useCallback((to: S) => {
    const at = stepsBehind(window.history.state, form, steps)
    if (at > 0) { closing.current = to; window.history.go(-at); return }
    window.history.replaceState(tagged(to, true), '')
    show(to)
  }, [form, steps, show, tagged])

  /** The Back button on the screen does what the phone's Back does. */
  const back = useCallback(() => window.history.back(), [])

  return { step: at.step, dir: at.dir, go, open, close, back }
}
