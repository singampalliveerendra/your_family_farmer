import { produceNameToTe } from '@/lib/produceNamesTe'

/* The "What are you selling?" picture grid of the Add-produce screens
 * (farmers' complaint 2026-12-15: too many boxes to fill). One tap fills the
 * name, icon, category, unit and how long it stays fresh, so a farmer only
 * types when their crop is not in the grid. Everything stays editable.
 *
 * Names are the English keys of PRODUCE_NAME_TE, so the Telugu label and the
 * bilingual search work for them. Shelf life is a sensible starting point the
 * farmer can change, not a rule. Hard-to-weigh produce (papaya, pomegranate,
 * coconut, watermelon) is sold per piece (decision 2026-12-14). Pure. */

export type CatalogItem = {
  name: string
  emoji: string
  category: 'vegetables' | 'fruits' | 'grains' | 'oils' | 'leafy' | 'spices' | 'other'
  unit: 'kg' | 'piece' | 'bunch' | 'litre' | 'gram'
  shelfLifeDays: number
}

export const PRODUCE_CATALOG: CatalogItem[] = [
  { name: 'Tomato', emoji: '🍅', category: 'vegetables', unit: 'kg', shelfLifeDays: 7 },
  { name: 'Brinjal', emoji: '🍆', category: 'vegetables', unit: 'kg', shelfLifeDays: 5 },
  { name: 'Okra', emoji: '🫛', category: 'vegetables', unit: 'kg', shelfLifeDays: 3 },
  { name: 'Green chilli', emoji: '🌶️', category: 'vegetables', unit: 'kg', shelfLifeDays: 7 },
  { name: 'Onion', emoji: '🧅', category: 'vegetables', unit: 'kg', shelfLifeDays: 30 },
  { name: 'Potato', emoji: '🥔', category: 'vegetables', unit: 'kg', shelfLifeDays: 30 },
  { name: 'Carrot', emoji: '🥕', category: 'vegetables', unit: 'kg', shelfLifeDays: 10 },
  { name: 'Beans', emoji: '🫘', category: 'vegetables', unit: 'kg', shelfLifeDays: 4 },
  { name: 'Cabbage', emoji: '🥬', category: 'vegetables', unit: 'kg', shelfLifeDays: 10 },
  { name: 'Cauliflower', emoji: '🥦', category: 'vegetables', unit: 'piece', shelfLifeDays: 5 },
  { name: 'Cucumber', emoji: '🥒', category: 'vegetables', unit: 'kg', shelfLifeDays: 5 },
  { name: 'Bottle gourd', emoji: '🥒', category: 'vegetables', unit: 'piece', shelfLifeDays: 7 },
  { name: 'Bitter gourd', emoji: '🥒', category: 'vegetables', unit: 'kg', shelfLifeDays: 5 },
  { name: 'Ridge gourd', emoji: '🥒', category: 'vegetables', unit: 'kg', shelfLifeDays: 4 },
  { name: 'Drumstick', emoji: '🌿', category: 'vegetables', unit: 'bunch', shelfLifeDays: 5 },
  { name: 'Capsicum', emoji: '🫑', category: 'vegetables', unit: 'kg', shelfLifeDays: 7 },
  { name: 'Sweet potato', emoji: '🍠', category: 'vegetables', unit: 'kg', shelfLifeDays: 20 },
  { name: 'Spinach', emoji: '🥬', category: 'leafy', unit: 'bunch', shelfLifeDays: 2 },
  { name: 'Amaranth', emoji: '🥬', category: 'leafy', unit: 'bunch', shelfLifeDays: 2 },
  { name: 'Gongura', emoji: '🌿', category: 'leafy', unit: 'bunch', shelfLifeDays: 2 },
  { name: 'Coriander', emoji: '🌿', category: 'leafy', unit: 'bunch', shelfLifeDays: 3 },
  { name: 'Curry leaves', emoji: '🌿', category: 'leafy', unit: 'bunch', shelfLifeDays: 5 },
  { name: 'Mint', emoji: '🌿', category: 'leafy', unit: 'bunch', shelfLifeDays: 3 },
  { name: 'Banana', emoji: '🍌', category: 'fruits', unit: 'kg', shelfLifeDays: 4 },
  { name: 'Mango', emoji: '🥭', category: 'fruits', unit: 'kg', shelfLifeDays: 5 },
  { name: 'Papaya', emoji: '🍈', category: 'fruits', unit: 'piece', shelfLifeDays: 4 },
  { name: 'Pomegranate', emoji: '🍎', category: 'fruits', unit: 'piece', shelfLifeDays: 14 },
  { name: 'Guava', emoji: '🍐', category: 'fruits', unit: 'kg', shelfLifeDays: 5 },
  { name: 'Lemon', emoji: '🍋', category: 'fruits', unit: 'kg', shelfLifeDays: 10 },
  { name: 'Coconut', emoji: '🥥', category: 'fruits', unit: 'piece', shelfLifeDays: 30 },
  { name: 'Watermelon', emoji: '🍉', category: 'fruits', unit: 'piece', shelfLifeDays: 10 },
  { name: 'Sapota', emoji: '🟤', category: 'fruits', unit: 'kg', shelfLifeDays: 5 },
  { name: 'Rice', emoji: '🌾', category: 'grains', unit: 'kg', shelfLifeDays: 180 },
  { name: 'Millet', emoji: '🌾', category: 'grains', unit: 'kg', shelfLifeDays: 180 },
  { name: 'Groundnut', emoji: '🥜', category: 'grains', unit: 'kg', shelfLifeDays: 60 },
  { name: 'Turmeric', emoji: '🫚', category: 'spices', unit: 'kg', shelfLifeDays: 180 },
  { name: 'Ginger', emoji: '🫚', category: 'spices', unit: 'kg', shelfLifeDays: 20 },
  { name: 'Garlic', emoji: '🧄', category: 'spices', unit: 'kg', shelfLifeDays: 60 },
  { name: 'Jaggery', emoji: '🟫', category: 'other', unit: 'kg', shelfLifeDays: 180 },
]

/** The Telugu name for a catalogue item (the dictionary has every one). */
export function catalogLabelTe(item: CatalogItem): string {
  return produceNameToTe(item.name) ?? item.name
}

/** The catalogue item a typed or saved name matches, English or Telugu, any case. */
export function catalogFor(name: string | null | undefined): CatalogItem | null {
  const n = String(name ?? '').trim().toLowerCase()
  if (!n) return null
  return PRODUCE_CATALOG.find((c) => c.name.toLowerCase() === n || catalogLabelTe(c) === n) ?? null
}

/** Grid search: English or Telugu, anywhere in the name. Empty query = all. */
export function searchCatalog(query: string): CatalogItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return PRODUCE_CATALOG
  return PRODUCE_CATALOG.filter((c) => c.name.toLowerCase().includes(q) || catalogLabelTe(c).includes(q))
}
