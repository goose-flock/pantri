// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Words and amounts as the list shows them. Pure. */
import { formatQty } from '../../domain/units'
import { AISLE_LABELS, isAisle } from '../../domain/categories'

/** Items are stored as typed ("sourdough loaf"); the list shows the first letter up. */
export function displayName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** What a line is for: "for Week of 30 Nov" when it came with a title (a recipe, a plan, a staples set), else "". */
export function forText(sourceTitle: string | null | undefined): string {
  const t = sourceTitle?.trim()
  return t ? `for ${t}` : ''
}

/** "400 g", "×6", "2 L", "" when there is no amount. A count has no unit and gets the cross. */
export function amountText(qty: number | null, unit: string | null): string {
  if (qty == null) return unit ?? ''
  const s = formatQty({ qty, unit })
  if (unit == null) return `×${s}`
  return s.replace(/ l$/, ' L')
}

/** The aisle's name on screen: the store's own label, else the default English one. */
export function aisleLabel(aisle: string, labels: Readonly<Record<string, string>> = {}): string {
  return labels[aisle] ?? (isAisle(aisle) ? AISLE_LABELS[aisle] : aisle)
}

/** Android font scale above which Slip drops to one column. */
export const ONE_COLUMN_FONT_SCALE = 1.5
export const columnsFor = (fontScale: number): 1 | 2 => (fontScale > ONE_COLUMN_FONT_SCALE ? 1 : 2)

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const two = (n: number) => String(n).padStart(2, '0')

/** "DUE SAT 9:00", "DUE TODAY 18:00", "DUE TOMORROW 9:00": the header's status line. `now` is injected for tests. */
export function dueLabel(dueAt: number, now: number = Date.now()): string {
  const d = new Date(dueAt)
  const n = new Date(now)
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(d) - day(n)) / 86_400_000)
  const when = diff === 0 ? 'TODAY' : diff === 1 ? 'TOMORROW' : DAYS[d.getDay()]
  return `DUE ${when} ${d.getHours()}:${two(d.getMinutes())}`
}

const UNIT_WORDS: Record<string, [string, string]> = {
  g: ['gram', 'grams'], kg: ['kilogram', 'kilograms'], l: ['litre', 'litres'], ml: ['millilitre', 'millilitres'], oz: ['ounce', 'ounces'], lb: ['pound', 'pounds'],
}

/** "1 kilogram", "400 grams", "8 pieces" (a count has no unit), "" for no amount. */
export function spokenAmount(qty: number | null, unit: string | null): string {
  if (qty == null) return unit ?? ''
  if (!unit) return `${qty} ${qty === 1 ? 'piece' : 'pieces'}`
  const w = UNIT_WORDS[unit]
  return `${qty} ${w ? (qty === 1 ? w[0] : w[1]) : unit}`
}
