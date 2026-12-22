import { isOilOrGheeName } from './feedSearch'
import { matchesCategoryKeywords } from './produceSearch'

/* Which category a produce belongs to on the buyer side. One rule for the home
 * page's chips and /api/produce/search, which used to keep a copy each. */

type Categorised = { name?: string | null; variety?: string | null; category?: string | null; translations?: unknown }

// For older listings that have no `category`: guessed from the crop's name.
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  vegetables: [
    'tomato', 'capsicum', 'brinjal', 'eggplant', 'bean', 'pea', 'pumpkin',
    'gourd', 'onion', 'potato', 'garlic', 'carrot', 'radish', 'cucumber',
    'okra', 'ladyfinger', 'drumstick', 'ridge gourd', 'bottle gourd', 'chilli',
    'pepper', 'bitter gourd', 'cluster bean', 'snake gourd',
  ],
  fruits: [
    'mango', 'banana', 'papaya', 'guava', 'pomegranate', 'orange', 'lime',
    'lemon', 'coconut', 'tamarind', 'jackfruit', 'sapota', 'fig', 'grapes',
    'watermelon', 'muskmelon', 'pineapple', 'custard apple',
  ],
  grains: [
    'rice', 'wheat', 'jowar', 'bajra', 'ragi', 'maize', 'corn', 'dal',
    'lentil', 'chickpea', 'groundnut', 'sesame', 'turmeric', 'ginger',
    'pulses', 'toor', 'moong', 'urad', 'chana',
  ],
  leafy: [
    'spinach', 'methi', 'fenugreek', 'coriander', 'mint', 'curry',
    'amaranth', 'sorrel', 'moringa', 'drumstick leaves', 'palak',
  ],
  spices: [
    'turmeric', 'ginger', 'chilli', 'pepper', 'cardamom', 'clove',
    'cinnamon', 'cumin', 'coriander seed', 'mustard', 'fenugreek seed',
    'tamarind', 'curry leaf', 'garlic', 'nutmeg', 'fennel', 'asafoetida',
  ],
}

/**
 * The category to file and show it under. "Oils & Ghee" (owner, 2026-12-22) is
 * newer than the products: every oil and ghee was saved as "Other", so those
 * are recognised by name. Any other pick by the seller stands.
 */
export function shownCategory(p: Categorised): string | null {
  if ((!p.category || p.category === 'other') && isOilOrGheeName(p)) return 'oils'
  return p.category || null
}

export function inCategory(p: Categorised, category: string): boolean {
  const own = shownCategory(p)
  return own ? own === category : matchesCategoryKeywords(p, CATEGORY_KEYWORDS[category] ?? [])
}
