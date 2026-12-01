// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The writing view's live preview: what the typed text would become, grouped by aisle in the store's
 * order, with every entry that matches an open item marked (the add bar as search). Pure; the screen calls it 150 ms
 * after the last keystroke and hands `combine` and `skip` to `bulkAdd`.
 */
import type { Item } from '../../data/types'
import { maxQty, type CombineMode } from '../../data/repo/item'
import { categorise } from '../../domain/categorise'
import { groupByAisle } from '../../domain/categories'
import { parseBulk } from '../../domain/parse'
import { canonicalKey } from '../../domain/text'
import { addQty, convert, type Qty } from '../../domain/units'
import { aisleLabel, amountText, displayName } from '../list/format'

/** A shared list holds at most this many live items. */
export const SHARED_LIST_LIMIT = 300

export interface PreviewContext {
  /** the open items of the list (not ticked, not Not here) */
  open: readonly Item[]
  /** canonicalKey(name) -> aisle, the user's corrections */
  overrides: ReadonlyMap<string, string>
  aisleOrder: readonly string[]
  labels?: Readonly<Record<string, string>>
  /** the user's pick per entry, keyed by canonicalKey(name) so it survives edits that shift the positions; the default is 'max' */
  choices?: Readonly<Record<string, CombineMode>>
  /** live items on the list now; given only for a shared list, to enforce the 300 cap */
  sharedLiveItems?: number | null
}

/** new = a line will be added; already = on the list, nothing changes; change = an open line's amount changes. */
export type EntryStatus = 'new' | 'already' | 'change'

export interface PreviewEntry {
  /** position in `parseBulk(text).items` */
  index: number
  name: string
  /** "400 g", "×6", "" */
  amount: string
  status: EntryStatus
  /** the open line this entry matches: "ALREADY ON THE LIST · 1 L" */
  onList?: { name: string; amount: string }
  /** a changed line: "Milk to 2 L" */
  changeText?: string
  /** the segmented choice, only when both amounts are given, combine and differ */
  choice?: { value: CombineMode; make: string; add: string }
}

export interface PreviewGroup {
  aisle: string
  label: string
  entries: PreviewEntry[]
}

export interface PreviewSlab {
  /** "15 ITEMS" */
  label: string
  /** "Add 14 · Milk to 2 L" */
  figure: string
}

export interface Preview {
  /** non-empty text lines */
  lines: number
  /** parsed entries (the "ITEMS" of the meta line) */
  entries: number
  groups: PreviewGroup[]
  skipped: string[]
  newLines: number
  changed: number
  /** for bulkAdd, indexed like parseBulk(text).items */
  combine: Array<CombineMode | undefined>
  skip: number[]
  /** null when nothing would be added or changed */
  slab: PreviewSlab | null
  /** what the List says after the add: "Added 14 · Milk to 2 L" */
  toast: string | null
  /** "Shared lists hold up to 300 items." replaces the slab */
  refused: 'shared-full' | null
}

const sameQty = (a: Qty, b: Qty): boolean => a.qty === b.qty && a.unit === b.unit
const byCreated = (a: Item, b: Item): number => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)

export function previewEntries(text: string, ctx: PreviewContext): Preview {
  const parsed = parseBulk(text)
  const open = [...ctx.open].sort(byCreated)
  const combine: Array<CombineMode | undefined> = []
  const skip: number[] = []
  const entries: Array<PreviewEntry & { aisle: string }> = []

  parsed.items.forEach((p, index) => {
    const key = canonicalKey(p.name)
    const aisle = p.aisle ?? categorise(p.name, { overrides: ctx.overrides }).aisle
    const entryQty: Qty = { qty: p.qty, unit: p.unit }
    const base = { index, aisle, name: displayName(p.name), amount: amountText(p.qty, p.unit) }
    // the same line items.add would fold into: the first open line with this name and a combinable unit
    const match = key ? open.find((i) => canonicalKey(i.name) === key && addQty({ qty: i.qty, unit: i.unit }, entryQty) !== null) : undefined
    if (!match) {
      entries.push({ ...base, status: 'new' })
      return
    }
    const cur: Qty = { qty: match.qty, unit: match.unit }
    const onList = { name: displayName(match.name), amount: amountText(match.qty, match.unit) }
    // no amount asked for, or the same amount: it is already there, and is not added again
    const entryInCur = p.qty != null && cur.qty != null ? convert(p.qty, p.unit, cur.unit) : null
    if (p.qty == null || (cur.qty != null && entryInCur === cur.qty)) {
      entries.push({ ...base, status: 'already', onList })
      skip.push(index)
      return
    }
    const asMax = maxQty(cur, entryQty)!
    const asAdd = addQty(cur, entryQty)!
    // an open line with no amount that gets one: both ways give the same, so there is no choice to offer
    const offer = cur.qty != null
    const pick: CombineMode = offer ? (ctx.choices?.[key] ?? 'max') : 'max'
    const result = pick === 'max' ? asMax : asAdd
    combine[index] = pick
    if (sameQty(result, cur)) {
      // "milk 500 ml" onto 1 L with MAKE IT: the larger is what is there
      entries.push({
        ...base,
        status: 'already',
        onList,
        choice: offer ? { value: pick, make: `Make it ${amountText(asMax.qty, asMax.unit)}`, add: `Add · ${amountText(asAdd.qty, asAdd.unit)}` } : undefined,
      })
      skip.push(index)
      return
    }
    entries.push({
      ...base,
      status: 'change',
      onList,
      changeText: `${onList.name} to ${amountText(result.qty, result.unit)}`,
      choice: offer ? { value: pick, make: `Make it ${amountText(asMax.qty, asMax.unit)}`, add: `Add · ${amountText(asAdd.qty, asAdd.unit)}` } : undefined,
    })
  })

  const newLines = entries.filter((e) => e.status === 'new').length
  const changes = entries.filter((e) => e.status === 'change')
  const refused =
    ctx.sharedLiveItems != null && newLines > 0 && ctx.sharedLiveItems + newLines > SHARED_LIST_LIMIT ? ('shared-full' as const) : null

  let figure: string | null = null
  if (newLines > 0) {
    figure = `Add ${newLines}`
    if (changes.length === 1) figure += ` · ${changes[0].changeText}`
    else if (changes.length > 1) figure += ` · ${changes.length} changed`
  } else if (changes.length === 1) figure = changes[0].changeText!
  else if (changes.length > 1) figure = `${changes.length} changed`

  let toast: string | null = null
  if (newLines > 0) toast = `Added ${newLines}` + (changes.length === 1 ? ` · ${changes[0].changeText}` : changes.length > 1 ? ` · ${changes.length} changed` : '')
  else if (changes.length === 1) toast = changes[0].changeText!
  else if (changes.length > 1) toast = `${changes.length} changed`

  const groups = groupByAisle(entries, ctx.aisleOrder).map((g) => ({
    aisle: g.aisle,
    label: aisleLabel(g.aisle, ctx.labels),
    entries: g.items,
  }))
  return {
    lines: text.split(/\r?\n/).filter((l) => l.trim()).length,
    entries: parsed.items.length,
    groups,
    skipped: parsed.skipped,
    newLines,
    changed: changes.length,
    combine,
    skip,
    slab: figure && !refused ? { label: `${parsed.items.length} ${parsed.items.length === 1 ? 'item' : 'items'}`, figure } : null,
    toast,
    refused,
  }
}
