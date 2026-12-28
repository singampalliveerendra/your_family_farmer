/* The Add-produce screens (farmers' complaint 2026-12-15: one long page with
 * ~25 boxes was confusing). One question per screen: the must-fill screens
 * first, then one optional "make it special" screen, then Check & Publish.
 *
 *   what     → What are you selling? (picture grid, or type a name)
 *   grower   → Who grew it? — aggregators only
 *   photo    → Add a photo (optional, owner 2026-12-28; was required)
 *   price    → How do you want to sell + price (SellHowFields)
 *   stock    → How much, and how long it stays fresh
 *   delivery → Delivery
 *   extras   → optional details as "+ Add" cards, one screen, can be skipped
 *   review   → the buyer's card + a summary; Publish
 *
 * A new produce starts on `what`; an edit opens on `review`, where every
 * summary row jumps to its screen. Pure — the forms and the tests use it. */

export type WizardStep = 'what' | 'grower' | 'photo' | 'price' | 'stock' | 'delivery' | 'extras' | 'review'

export function wizardSteps(opts: { isAggregator: boolean }): WizardStep[] {
  return [
    'what',
    ...(opts.isAggregator ? (['grower'] as const) : []),
    'photo', 'price', 'stock', 'delivery', 'extras', 'review',
  ]
}

export const WIZARD_STEP_TITLE: Record<WizardStep, { en: string; te: string }> = {
  what: { en: 'What are you selling?', te: 'మీరు ఏమి అమ్ముతున్నారు?' },
  grower: { en: 'Who grew it?', te: 'ఎవరు పండించారు?' },
  photo: { en: 'Add a photo (optional)', te: 'ఫోటో పెట్టండి (ఐచ్ఛికం)' },
  price: { en: 'How do you want to sell?', te: 'ఎలా అమ్మాలనుకుంటున్నారు?' },
  stock: { en: 'How much do you have?', te: 'మీ దగ్గర ఎంత ఉంది?' },
  delivery: { en: 'Delivery', te: 'డెలివరీ' },
  extras: { en: 'Make your produce special (optional)', te: 'మీ ఉత్పత్తిని ప్రత్యేకంగా చూపండి (ఐచ్ఛికం)' },
  review: { en: 'Check and publish', te: 'చూసి ప్రచురించండి' },
}

/** The screen a form opens on: a new produce at the start, an edit at Check. */
export function firstWizardStep(isEdit: boolean): WizardStep {
  return isEdit ? 'review' : 'what'
}

export function nextWizardStep(steps: WizardStep[], at: WizardStep): WizardStep {
  const i = steps.indexOf(at)
  return i < 0 ? steps[0] : steps[Math.min(i + 1, steps.length - 1)]
}

export function prevWizardStep(steps: WizardStep[], at: WizardStep): WizardStep | null {
  const i = steps.indexOf(at)
  return i > 0 ? steps[i - 1] : null
}

/** "Step 3 of 8" — 1-based, for the progress bar. */
export function wizardPosition(steps: WizardStep[], at: WizardStep): { n: number; of: number } {
  return { n: Math.max(0, steps.indexOf(at)) + 1, of: steps.length }
}

/**
 * The first screen (in order) whose check fails, with its message — where
 * Publish sends the farmer when something is missing, instead of an error at
 * the bottom of a long page. `check` returns the screen's error or null.
 */
export function firstFailingStep<E>(steps: WizardStep[], check: (s: WizardStep) => E | null): { step: WizardStep; error: E } | null {
  for (const s of steps) {
    const error = check(s)
    if (error) return { step: s, error }
  }
  return null
}

/** Shown on the photo screen while there is none: it can be skipped. */
export const NO_PHOTO_NOTE = {
  en: 'No photo now? You can skip this and add one later. Buyers will see the icon instead.',
  te: 'ఇప్పుడు ఫోటో లేదా? దాటవేసి తర్వాత పెట్టవచ్చు. అప్పటివరకు కొనుగోలుదారులకు ఐకాన్ కనిపిస్తుంది.',
}
export const SKIP_PHOTO = { en: 'Skip photo ›', te: 'దాటవేయండి ›' }
