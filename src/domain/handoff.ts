// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Turns the input of the `pantri.add_items` action (contract in @goose/flock-events) into the ingredient lines the
 * stock plan and the item repo work with. Pure; never throws. The wire shape is checked by the kit's
 * `validateActionApply` before anything gets here. See docs/handoff.md.
 */
import type { PantriAddItemsInput } from '@goose/flock-events'
import { parseUnit } from './units'
import type { Ingredient } from './stockPlan'

/** Trimmed names, canonical units, an unknown unit kept as text in the note (the amount is dropped with it). */
export function toIngredients(input: PantriAddItemsInput): Ingredient[] {
  return input.items.map((raw) => {
    let qty = raw.qty == null ? null : Math.round(raw.qty * 1000) / 1000
    let unit: string | null = null
    let note = raw.note?.trim() || null
    const rawUnit = raw.unit?.trim()
    if (rawUnit) {
      const u = parseUnit(rawUnit)
      if (typeof u === 'string') unit = u
      else if (u === undefined) {
        // Unknown unit: keep amount and unit as text and drop the numeric amount, so it can never sum with a plain count.
        const text = qty != null ? `${qty} ${rawUnit}` : rawUnit
        note = note ? `${text}; ${note}` : text
        qty = null
      }
    }
    const out: Ingredient = { name: raw.name.trim(), qty, unit, note }
    if (raw.optional === true) out.optional = true
    if (raw.aisle) out.aisle = raw.aisle
    return out
  })
}
