// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Staples sets for the sheet, the screens and the empty list's pill: saved sets are templates; **Usual** is
 * computed from the trip log and never stored. Adding uses `items.addMany`, never `applyTemplate`, so adding staples twice
 * never doubles the milk: what is already open is not pre-checked.
 */
import type { Repos } from '../../data/repo'
import { usualsFromTrips, type UsualItem } from '../../domain/usuals'
import { canonicalKey } from '../../domain/text'

export const USUAL_ID = 'usual'

export interface StapleLine {
  /** canonicalKey of the name: the identity used to see what is already open */
  key: string
  name: string
  qty: number | null
  unit: string | null
  aisle: string
  note: string | null
  /** already open on the list: shown as ON THE LIST and not pre-checked */
  onList: boolean
}

export interface StapleSet {
  /** the template id, or 'usual' */
  id: string
  name: string
  learned: boolean
  lines: StapleLine[]
}

const fromUsual = (u: UsualItem, onList: boolean): StapleLine => ({ key: u.key, name: u.name, qty: u.qty, unit: u.unit, aisle: u.aisle, note: null, onList })

/** Keys of the items open (not ticked) on the list. Not here items count as open: they are still on the list. */
export async function openKeys(repos: Repos, listId: string): Promise<Set<string>> {
  const items = await repos.items.forList(listId, { includeChecked: false })
  return new Set(items.map((i) => i.normalizedName || canonicalKey(i.name)))
}

/** The Usual set of a list as a staples set (null with fewer than 3 items). `open` marks the lines already on the list. */
export async function usualSet(repos: Repos, listId: string, open: ReadonlySet<string> = new Set()): Promise<StapleSet | null> {
  const u = usualsFromTrips(await repos.trips.forList(listId, 4), open)
  const lines = [...u.items.map((x) => fromUsual(x, false)), ...u.onList.map((x) => fromUsual(x, true))]
  return lines.length ? { id: USUAL_ID, name: 'Usual', learned: true, lines } : null
}

/** Usual first when it exists, then the saved sets by name. */
export async function loadStapleSets(repos: Repos, listId: string): Promise<StapleSet[]> {
  const open = await openKeys(repos, listId)
  const sets: StapleSet[] = []
  const usual = await usualSet(repos, listId, open)
  if (usual) sets.push(usual)
  for (const t of await repos.templates.all()) {
    const full = await repos.templates.get(t.id)
    if (!full) continue
    sets.push({
      id: full.id,
      name: full.name,
      learned: false,
      lines: full.items.map((i) => {
        const key = canonicalKey(i.name)
        return { key, name: i.name, qty: i.qty, unit: i.unit, aisle: i.aisle, note: i.note, onList: open.has(key) }
      }),
    })
  }
  return sets
}

/** Keys pre-checked in the sheet: everything not already open. */
export const checkedByDefault = (set: StapleSet): Set<string> => new Set(set.lines.filter((l) => !l.onList).map((l) => l.key))

export const addCount = (set: StapleSet, checked: ReadonlySet<string>): number => set.lines.filter((l) => !l.onList && checked.has(l.key)).length

/** What the first set would add (the List's `ADD STAPLES · N` pill); 0 when there is no set. */
export async function staplesCountFor(repos: Repos, listId: string): Promise<number> {
  const first = (await loadStapleSets(repos, listId))[0]
  return first ? first.lines.filter((l) => !l.onList).length : 0
}

/** Adds the checked lines that are not open yet. Returns how many were added. */
export async function addStaples(repos: Repos, listId: string, set: StapleSet, checked: ReadonlySet<string>, addedBy: string | null): Promise<number> {
  const lines = set.lines.filter((l) => !l.onList && checked.has(l.key))
  if (!lines.length) return 0
  const res = await repos.items.addMany(
    listId,
    lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, aisle: l.aisle, note: l.note, sourceApp: 'template', sourceRef: set.id, sourceTitle: set.name, addedBy })),
  )
  return res.length
}
