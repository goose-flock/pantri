// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Units and quantities. Pure.
 *
 * Canonical unit keys are short ASCII strings stored in the database. A NULL
 * unit means "a count of things" (3 apples). Mass and volume units convert
 * inside their family; named count units (can, pack, bunch ...) only combine
 * with themselves.
 */

export type UnitFamily = 'mass' | 'volume' | 'count' | 'named'

interface UnitDef {
  key: string
  family: UnitFamily
  /** Factor to the family base: g for mass, ml for volume. */
  toBase: number
  aliases: string[]
}

const DEFS: UnitDef[] = [
  { key: 'g', family: 'mass', toBase: 1, aliases: ['g', 'gr', 'gram', 'grams', 'gramme', 'grammes', 'grs'] },
  { key: 'kg', family: 'mass', toBase: 1000, aliases: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'kilogramme'] },
  { key: 'oz', family: 'mass', toBase: 28.349523125, aliases: ['oz', 'ounce', 'ounces'] },
  { key: 'lb', family: 'mass', toBase: 453.59237, aliases: ['lb', 'lbs', 'pound', 'pounds'] },
  { key: 'ml', family: 'volume', toBase: 1, aliases: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'] },
  { key: 'cl', family: 'volume', toBase: 10, aliases: ['cl', 'centiliter', 'centilitre', 'centiliters', 'centilitres'] },
  { key: 'dl', family: 'volume', toBase: 100, aliases: ['dl', 'deciliter', 'decilitre', 'deciliters', 'decilitres'] },
  { key: 'l', family: 'volume', toBase: 1000, aliases: ['l', 'lt', 'ltr', 'liter', 'liters', 'litre', 'litres'] },
  { key: 'tsp', family: 'volume', toBase: 4.92892159375, aliases: ['tsp', 'tsps', 'teaspoon', 'teaspoons'] },
  { key: 'tbsp', family: 'volume', toBase: 14.78676478125, aliases: ['tbsp', 'tbsps', 'tbs', 'tablespoon', 'tablespoons'] },
  { key: 'floz', family: 'volume', toBase: 29.5735295625, aliases: ['floz', 'fl oz', 'fluid ounce', 'fluid ounces'] },
  { key: 'cup', family: 'volume', toBase: 236.5882365, aliases: ['cup', 'cups'] },
  { key: 'pack', family: 'named', toBase: 1, aliases: ['pack', 'packs', 'packet', 'packets', 'pkg', 'package', 'packages'] },
  { key: 'can', family: 'named', toBase: 1, aliases: ['can', 'cans', 'tin', 'tins'] },
  { key: 'bottle', family: 'named', toBase: 1, aliases: ['bottle', 'bottles', 'btl'] },
  { key: 'jar', family: 'named', toBase: 1, aliases: ['jar', 'jars'] },
  { key: 'bag', family: 'named', toBase: 1, aliases: ['bag', 'bags'] },
  { key: 'box', family: 'named', toBase: 1, aliases: ['box', 'boxes', 'carton', 'cartons'] },
  { key: 'bunch', family: 'named', toBase: 1, aliases: ['bunch', 'bunches'] },
  { key: 'head', family: 'named', toBase: 1, aliases: ['head', 'heads'] },
  { key: 'clove', family: 'named', toBase: 1, aliases: ['clove', 'cloves'] },
  { key: 'loaf', family: 'named', toBase: 1, aliases: ['loaf', 'loaves'] },
  { key: 'slice', family: 'named', toBase: 1, aliases: ['slice', 'slices'] },
  { key: 'stick', family: 'named', toBase: 1, aliases: ['stick', 'sticks'] },
  { key: 'roll', family: 'named', toBase: 1, aliases: ['roll', 'rolls'] },
  { key: 'sprig', family: 'named', toBase: 1, aliases: ['sprig', 'sprigs'] },
  { key: 'pinch', family: 'named', toBase: 1, aliases: ['pinch', 'pinches'] },
  { key: 'dash', family: 'named', toBase: 1, aliases: ['dash', 'dashes'] },
  { key: 'handful', family: 'named', toBase: 1, aliases: ['handful', 'handfuls'] },
  { key: 'stalk', family: 'named', toBase: 1, aliases: ['stalk', 'stalks'] },
]

const BY_KEY = new Map(DEFS.map((d) => [d.key, d]))
const BY_ALIAS = new Map<string, UnitDef>()
for (const d of DEFS) for (const a of d.aliases) BY_ALIAS.set(a, d)

/** Words that mean "a count" and therefore no unit: 2 pcs rice cakes. */
const COUNT_WORDS = new Set(['pc', 'pcs', 'piece', 'pieces', 'x', 'unit', 'units', 'ea', 'each'])

export const UNIT_KEYS = DEFS.map((d) => d.key)

/**
 * Map a word to a canonical unit key. Returns undefined when it is not a unit,
 * and null when it is a plain-count word (pcs, pieces).
 */
export function parseUnit(word: string): string | null | undefined {
  const w = word.toLowerCase().replace(/\.$/, '')
  if (COUNT_WORDS.has(w)) return null
  return BY_ALIAS.get(w)?.key
}

export function isKnownUnit(unit: string | null | undefined): boolean {
  return unit == null || BY_KEY.has(unit)
}

export function unitFamily(unit: string | null | undefined): UnitFamily {
  if (unit == null) return 'count'
  return BY_KEY.get(unit)?.family ?? 'named'
}

export interface Qty {
  qty: number | null
  unit: string | null
}

const round = (n: number): number => Math.round(n * 1000) / 1000

/** Convert an amount between two units of the same family; null when impossible. */
export function convert(qty: number, from: string | null, to: string | null): number | null {
  if (from === to) return qty
  const f = from == null ? undefined : BY_KEY.get(from)
  const t = to == null ? undefined : BY_KEY.get(to)
  if (!f || !t) return null
  if (f.family !== t.family) return null
  if (f.family === 'named') return null // different named units never convert
  return round((qty * f.toBase) / t.toBase)
}

/** Can these two quantities be added or subtracted? */
export function compatible(a: string | null, b: string | null): boolean {
  if (a === b) return true
  return convert(1, a, b) !== null
}

/** Express big/small metric amounts in the friendlier unit: 1500 g -> 1.5 kg, 0.25 kg -> 250 g. */
export function tidy(q: Qty): Qty {
  if (q.qty == null || q.unit == null) return q
  const v = q.qty
  if (q.unit === 'g' && v >= 1000) return { qty: round(v / 1000), unit: 'kg' }
  if (q.unit === 'kg' && v < 1) return { qty: round(v * 1000), unit: 'g' }
  if (q.unit === 'ml' && v >= 1000) return { qty: round(v / 1000), unit: 'l' }
  if (q.unit === 'l' && v < 1) return { qty: round(v * 1000), unit: 'ml' }
  return q
}

/**
 * Add two quantities of the same thing. A missing quantity means "unspecified,
 * one is enough": it never adds anything. Returns null when the units cannot be
 * combined (2 kg + 1 bunch); callers then keep both lines.
 */
export function addQty(a: Qty, b: Qty): Qty | null {
  if (a.qty == null && b.qty == null) return { qty: null, unit: a.unit ?? b.unit }
  if (a.qty == null) return { qty: b.qty, unit: b.unit }
  if (b.qty == null) return { qty: a.qty, unit: a.unit }
  const bInA = convert(b.qty, b.unit, a.unit)
  if (bInA === null) return null
  return tidy({ qty: round(a.qty + bInA), unit: a.unit })
}

/**
 * How much of `need` is still missing after `have`. `remaining` is 0 when the
 * need is covered; null when the units cannot be compared.
 */
export function subtractQty(need: Qty, have: Qty): { remaining: Qty } | null {
  if (need.qty == null) return { remaining: { qty: null, unit: need.unit } } // no amount asked: caller decides
  if (have.qty == null) return null
  const haveInNeed = convert(have.qty, have.unit, need.unit)
  if (haveInNeed === null) return null
  const left = round(need.qty - haveInNeed)
  return { remaining: tidy({ qty: Math.max(0, left), unit: need.unit }) }
}

const FRACTIONS: Array<[number, string]> = [[0.25, '¼'], [0.5, '½'], [0.75, '¾']]

/** "1.5 kg", "2", "½ cup", "500 g". Empty string when there is no quantity. On screen litres read "2 L"; `plain` (shared text) keeps "2 l". */
export function formatQty(q: Qty, plain = false): string {
  const displayUnit = (u: string): string => (!plain && u === 'l' ? 'L' : u)
  if (q.qty == null) return q.unit ? displayUnit(q.unit) : ''
  const t = tidy(q)
  const whole = Math.floor(t.qty ?? 0)
  const frac = round((t.qty ?? 0) - whole)
  let n: string
  const f = FRACTIONS.find(([v]) => v === frac)
  if (f && (t.unit === 'cup' || t.unit === 'tsp' || t.unit === 'tbsp')) n = whole ? `${whole}${f[1]}` : f[1]
  else n = String(round(t.qty ?? 0))
  return t.unit ? `${n} ${displayUnit(t.unit)}` : n
}
