// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The arithmetic of dragging an aisle row to a new place. Pure. */

/** The index a row dragged from `from` by `dy` points lands on, among `count` rows of `rowH` points. */
export function targetIndex(from: number, dy: number, rowH: number, count: number): number {
  return Math.max(0, Math.min(count - 1, Math.round(from + dy / rowH)))
}

/** How far row `index` shifts while row `from` is held over `over`: the rows it passes make room. */
export function rowOffset(index: number, from: number, over: number, rowH: number): number {
  if (index === from) return 0
  if (from < over && index > from && index <= over) return -rowH
  if (over < from && index >= over && index < from) return rowH
  return 0
}

/** The order after moving the aisle at `from` to `to`. */
export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  const [x] = next.splice(from, 1)
  next.splice(Math.max(0, Math.min(to, next.length)), 0, x)
  return next
}
