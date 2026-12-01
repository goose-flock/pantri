// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Pure helpers of the Lists sheet. */

/** "List 2", or the next free number. Names compare without case. */
export function nextListName(names: readonly string[]): string {
  const used = new Set(names.map((n) => n.trim().toLowerCase()))
  for (let n = 2; ; n++) if (!used.has(`list ${n}`)) return `List ${n}`
}

export interface DueChoice {
  label: string
  /** epoch ms, or null for "Clear" */
  at: number | null
}

/** "Today 18:00", "Tomorrow 9:00", "Saturday 9:00" (only when it is a different day from the first two), "Clear". Due only sets `dueAt`: no notification. */
export function dueChoices(now: number): DueChoice[] {
  const d = new Date(now)
  const at = (days: number, hour: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, hour, 0, 0, 0).getTime()
  const out: DueChoice[] = [
    { label: 'Today 18:00', at: at(0, 18) },
    { label: 'Tomorrow 9:00', at: at(1, 9) },
  ]
  const untilSaturday = (6 - d.getDay() + 7) % 7
  if (untilSaturday >= 2) out.push({ label: 'Saturday 9:00', at: at(untilSaturday, 9) })
  out.push({ label: 'Clear', at: null })
  return out
}

/** The new order after dragging row `from` by `dy` pixels over rows `rowHeight` tall. Clamped to the list. */
export function dragTarget(from: number, dy: number, rowHeight: number, count: number): number {
  return Math.max(0, Math.min(count - 1, from + Math.round(dy / rowHeight)))
}

export function moveId<T>(ids: readonly T[], from: number, to: number): T[] {
  const out = [...ids]
  const [x] = out.splice(from, 1)
  out.splice(to, 0, x)
  return out
}
