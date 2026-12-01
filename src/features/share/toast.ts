// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { formatQty } from '../../domain/units'

/** "Eggs changed to 10 on another phone." after a sync in which another phone's edit won over this phone's. */
export function overwriteMessage(items: ReadonlyArray<{ name: string; qty: number | null; unit: string | null }>): string | null {
  if (!items.length) return null
  if (items.length > 1) return `${items.length} items changed on another phone.`
  const [i] = items
  const name = i.name.charAt(0).toUpperCase() + i.name.slice(1)
  return i.qty != null ? `${name} changed to ${formatQty({ qty: i.qty, unit: i.unit })} on another phone.` : `${name} changed on another phone.`
}
