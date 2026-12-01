// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Aisle / category keys. The key is what the database stores; labels are
 * English display defaults (the app translates them).
 */

export const AISLES = [
  'produce', 'meat_seafood', 'deli', 'dairy_eggs', 'bakery', 'frozen', 'beverages', 'snacks',
  'pantry', 'spices_sauces', 'baking', 'household', 'personal_care', 'baby_pet', 'other',
] as const
export type Aisle = (typeof AISLES)[number]

export const AISLE_LABELS: Record<Aisle, string> = {
  produce: 'Produce',
  meat_seafood: 'Meat & Seafood',
  deli: 'Deli',
  dairy_eggs: 'Dairy & Eggs',
  bakery: 'Bakery',
  frozen: 'Frozen',
  beverages: 'Beverages',
  snacks: 'Snacks',
  pantry: 'Pantry',
  spices_sauces: 'Spices & Sauces',
  baking: 'Baking',
  household: 'Household',
  personal_care: 'Personal Care',
  baby_pet: 'Baby & Pet',
  other: 'Other',
}

/** Walk order of a typical shop; a store can override it (store_aisle). */
export const DEFAULT_AISLE_ORDER: readonly Aisle[] = [
  'produce', 'bakery', 'deli', 'meat_seafood', 'dairy_eggs', 'frozen', 'pantry', 'spices_sauces',
  'baking', 'snacks', 'beverages', 'household', 'personal_care', 'baby_pet', 'other',
]

export const isAisle = (s: string): s is Aisle => (AISLES as readonly string[]).includes(s)

/** Pantri 1 stored English labels in `category`; this maps them to keys for the one-time import. */
export const V1_CATEGORY_MAP: Record<string, Aisle> = {
  Produce: 'produce',
  'Dairy & Eggs': 'dairy_eggs',
  'Meat & Seafood': 'meat_seafood',
  Pantry: 'pantry',
  Frozen: 'frozen',
  Bakery: 'bakery',
  Beverages: 'beverages',
  Snacks: 'snacks',
  Other: 'other',
}

const LABEL_ALIASES: Record<string, Aisle> = {
  fruit: 'produce', veg: 'produce', vegetables: 'produce', 'fruit & veg': 'produce', 'fruits and vegetables': 'produce',
  meat: 'meat_seafood', fish: 'meat_seafood', seafood: 'meat_seafood', butcher: 'meat_seafood',
  dairy: 'dairy_eggs', eggs: 'dairy_eggs', chilled: 'dairy_eggs',
  bread: 'bakery', drinks: 'beverages', drink: 'beverages',
  snack: 'snacks', sweets: 'snacks', cleaning: 'household', toiletries: 'personal_care', health: 'personal_care',
  pets: 'baby_pet', baby: 'baby_pet', pet: 'baby_pet', spices: 'spices_sauces', sauces: 'spices_sauces',
  condiments: 'spices_sauces', grocery: 'pantry', groceries: 'pantry', canned: 'pantry', 'dry goods': 'pantry',
  misc: 'other', miscellaneous: 'other',
}

/** "Dairy", "Meat & Seafood", "produce:" -> aisle key; undefined when the text is not an aisle name. */
export function aisleFromLabel(text: string): Aisle | undefined {
  const t = text.toLowerCase().replace(/[:\-–—]+$/, '').replace(/\s+/g, ' ').trim()
  if (!t) return undefined
  if (isAisle(t)) return t
  for (const a of AISLES) if (AISLE_LABELS[a].toLowerCase() === t) return a
  return LABEL_ALIASES[t]
}

/** Sort position of an aisle under an order; unknown aisles sit just before 'other'. */
export function aislePosition(aisle: string, order: readonly string[] = DEFAULT_AISLE_ORDER): number {
  const i = order.indexOf(aisle)
  if (i >= 0) return i
  const other = order.indexOf('other')
  return other >= 0 ? other - 0.5 : order.length
}

/**
 * A store's full aisle order: the saved order first, then every aisle that is
 * missing from it in its default relative position (appended before 'other').
 */
export function completeAisleOrder(saved: readonly string[]): string[] {
  const seen = new Set(saved)
  const rest = DEFAULT_AISLE_ORDER.filter((a) => !seen.has(a) && a !== 'other')
  const out = [...saved.filter((a) => a !== 'other'), ...rest]
  out.push('other')
  return out
}

/** Group items by aisle in the given order; empty aisles are skipped. */
export function groupByAisle<T extends { aisle: string }>(
  items: readonly T[],
  order: readonly string[] = DEFAULT_AISLE_ORDER,
): Array<{ aisle: string; items: T[] }> {
  const groups = new Map<string, T[]>()
  for (const it of items) {
    const g = groups.get(it.aisle)
    if (g) g.push(it)
    else groups.set(it.aisle, [it])
  }
  return [...groups.entries()]
    .sort((a, b) => aislePosition(a[0], order) - aislePosition(b[0], order) || a[0].localeCompare(b[0]))
    .map(([aisle, list]) => ({ aisle, items: list }))
}
