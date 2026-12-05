// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Cross-repository operations: the things the UI calls. Each runs in one
 * transaction so a failure leaves nothing half-done.
 */
import type { Repos } from '../data/repo'
import type { CombineMode } from '../data/repo/item'
import type { Item, ItemDraft, Stock } from '../data/types'
import { parseBulk } from '../domain/parse'
import { groupByAisle } from '../domain/categories'
import { toCsv, toText, type ExportItem, type ExportOptions, type TextOptions } from '../domain/export'
import type { ActionApplyEvent, PantriAddItemsInput } from '@goose/flock-events'
import { toIngredients } from '../domain/handoff'
import { planFromStock, planNeedsToList, planStockAfterTrip, type Ingredient } from '../domain/stockPlan'
import { fromJson, toJson } from '../data/repo/base'

// ── Bulk add ────────────────────────────────────────────────────────────────

export interface BulkAddResult {
  added: Item[]
  /** Lines folded into existing open lines. */
  merged: number
  skipped: string[]
}

export interface BulkAddOptions {
  /** How entry i folds into an open line with the same name: 'add' (default, as today) or 'max' (keep the larger amount). Indexed by position in `parseBulk(text).items`. */
  combine?: ReadonlyArray<CombineMode | undefined>
  /** Positions in `parseBulk(text).items` that are not added at all (the writing preview's "already on the list"). */
  skip?: readonly number[]
  /** Stamped as `added_by` on every row this call creates (the phone's name, or null). */
  addedBy?: string | null
}

/** Add pasted text ("2 kg rice, milk x2, eggs") to a list. Ticked markers ("[x]") are honoured. */
export async function bulkAdd(repos: Repos, listId: string, text: string, o: BulkAddOptions = {}): Promise<BulkAddResult> {
  const parsed = parseBulk(text)
  const skip = new Set(o.skip ?? [])
  return repos.db.transaction(async () => {
    const out: BulkAddResult = { added: [], merged: 0, skipped: parsed.skipped }
    for (const [idx, p] of parsed.items.entries()) {
      if (skip.has(idx)) continue
      const draft: ItemDraft = { name: p.name, qty: p.qty, unit: p.unit, note: p.note, aisle: p.aisle, sourceApp: 'manual', addedBy: o.addedBy ?? null }
      const r = await repos.items.add(listId, draft, { combine: o.combine?.[idx] })
      if (r.merged) out.merged++
      let item = r.item
      if (p.checked && !r.merged) item = (await repos.items.setChecked(item.id, true)) ?? item
      out.added.push(item)
    }
    return out
  })
}

// ── Templates ───────────────────────────────────────────────────────────────

export async function applyTemplate(repos: Repos, templateId: string, listId: string): Promise<Item[] | null> {
  const t = await repos.templates.get(templateId)
  if (!t) return null
  const res = await repos.items.addMany(
    listId,
    t.items.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, aisle: i.aisle, note: i.note, sourceApp: 'template', sourceRef: t.id, sourceTitle: t.name })),
  )
  return res.map((r) => r.item)
}

export async function saveListAsTemplate(repos: Repos, listId: string, name: string, o: { includeChecked?: boolean } = {}) {
  const items = await repos.items.forList(listId, { includeChecked: o.includeChecked ?? true })
  return repos.templates.create({
    name,
    items: items.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, aisle: i.aisle, note: i.note })),
  })
}

// ── Stock <-> list ──────────────────────────────────────────────────────────

/** Put stock marked "need" onto the list (once; idempotent). */
export async function needsToList(repos: Repos, listId: string): Promise<Item[]> {
  return repos.db.transaction(async () => {
    const open = (await repos.items.forList(listId, { includeChecked: false })).map((i) => i.name)
    const drafts = planNeedsToList(await repos.stock.lines(), open)
    const res = await repos.items.addMany(
      listId,
      drafts.map((d) => ({ name: d.name, qty: d.qty, unit: d.unit, aisle: d.aisle, sourceApp: 'stock', sourceRef: d.stockId })),
    )
    return res.map((r) => r.item)
  })
}

/** What a stock row looked like before a shop changed it; `prev` null = the shop created it. */
export interface StockBefore {
  id: string
  prev: { status: Stock['status']; qty: number | null; unit: string | null; aisle: string; bestBefore: string | null } | null
}

export interface TripResult {
  stocked: number
  cleared: number
  removedUnavailable: number
  /** what to put back to take the stock changes back */
  stockBefore: StockBefore[]
}

/**
 * Finish a shopping trip: ticked items become "have" in stock (amounts added; not with `stock: false`),
 * then ticked items are cleared from the list. Items marked "not here" stay
 * (default) or are removed. Nothing is stocked for lines that were not ticked. A row that was "need" starts again:
 * its old best-before date belonged to what ran out.
 */
export async function finishTrip(
  repos: Repos,
  listId: string,
  o: { clearChecked?: boolean; unavailable?: 'keep' | 'remove'; stock?: boolean } = {},
): Promise<TripResult> {
  return repos.db.transaction(async () => {
    const items = await repos.items.forList(listId)
    const bought = items.filter((i) => i.checked)
    const ups =
      o.stock === false
        ? []
        : planStockAfterTrip(
            bought.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, aisle: i.aisle })),
            await repos.stock.lines(),
          )
    const prior = new Map((await repos.stock.all()).map((s) => [s.id, s]))
    const stockBefore: StockBefore[] = []
    for (const u of ups) {
      const was = u.id ? prior.get(u.id) : undefined
      const row = await repos.stock.upsertByName({
        name: u.name, status: 'have', qty: u.qty, unit: u.unit, aisle: u.aisle,
        ...(was?.status === 'need' ? { bestBefore: null } : {}),
      })
      stockBefore.push({
        id: row.id,
        prev: was ? { status: was.status, qty: was.qty, unit: was.unit, aisle: was.aisle, bestBefore: was.bestBefore } : null,
      })
    }
    let cleared = 0
    if (o.clearChecked !== false) cleared = await repos.items.clearChecked(listId)
    let removedUnavailable = 0
    if (o.unavailable === 'remove') for (const i of items.filter((x) => x.unavailable)) if (await repos.items.remove(i.id)) removedUnavailable++
    return { stocked: ups.length, cleared, removedUnavailable, stockBefore }
  })
}

// ── Handoff receiver ────────────────────────────────────────────────────────

export interface HandoffOutcome {
  ok: boolean
  error?: string
  /** True when this event id was already applied; nothing changed. */
  duplicate?: boolean
  listId?: string
  /** Lines this apply created or changed. */
  added: Array<{ name: string; qty: number | null; unit: string | null }>
  /** Lines a re-send found already at the right amount (merged by sourceRef, nothing changed). */
  unchanged: number
  /** Ingredients left off because stock covers them. */
  covered: string[]
  /** Ingredients where units differ from stock, so they were added in full. */
  uncertain: string[]
  /** Stock names marked "use soon" that the recipe uses. */
  usesSoon: string[]
}

const empty = (): HandoffOutcome => ({ ok: true, added: [], unchanged: 0, covered: [], uncertain: [], usesSoon: [] })

/**
 * Apply `pantri.add_items`. The event is already checked by the kit's validateActionApply. Idempotent per event id
 * (handoff_log). The target list is the input's listId when that list exists, else `o.currentListId` (the list Pantri
 * shows). With subtractStock, ingredients already in the pantry are left off or reduced (see planFromStock). With a
 * sourceRef, a re-send folds into that source's open lines and keeps the larger amount, so nothing is added twice. One
 * transaction: nothing is half applied.
 */
export async function applyAddItems(
  repos: Repos,
  event: ActionApplyEvent<PantriAddItemsInput>,
  o: { currentListId: string },
): Promise<HandoffOutcome> {
  const input = event.input
  return repos.db.transaction(async () => {
    const seen = await repos.db.get<{ result: string; list_id: string | null }>('SELECT result, list_id FROM handoff_log WHERE id=?', [event.id])
    if (seen) return { ...fromJson(seen.result, empty()), duplicate: true, listId: seen.list_id ?? undefined }

    const listId = input.listId && (await repos.lists.get(input.listId)) ? input.listId : o.currentListId
    const out = empty()
    out.listId = listId
    const ingredients = toIngredients(input)
    let toAdd: Ingredient[] = ingredients
    if (input.subtractStock) {
      const plan = planFromStock(ingredients, await repos.stock.lines())
      // Carry each plan line through, so the note lands on the line that is uncertain, not on a same-named one.
      toAdd = plan.lines.flatMap((l): Ingredient[] => {
        if (l.action === 'covered' || !l.buy) return []
        const b: Ingredient = { ...l.ingredient, qty: l.buy.qty, unit: l.buy.unit }
        return [l.action === 'uncertain' ? { ...b, note: [b.note, 'check stock'].filter(Boolean).join('; ') } : b]
      })
      out.covered = plan.covered.map((c) => c.name)
      out.uncertain = plan.lines.filter((l) => l.action === 'uncertain').map((l) => l.ingredient.name)
      const names = new Map((await repos.stock.all()).map((s) => [s.id, s.name]))
      out.usesSoon = plan.usesSoon.map((id) => names.get(id) ?? id)
    }
    const sourceRef = input.sourceRef ?? input.recipe?.id ?? null
    const mergeSource = input.sourceRef
    // What the source's open lines hold now, to tell a changed line from one a re-send left as it was.
    const before = new Map<string, { qty: number | null; unit: string | null }>()
    if (mergeSource != null) {
      for (const i of await repos.items.forList(listId, { includeChecked: false })) {
        if (i.sourceRef === mergeSource) before.set(i.id, { qty: i.qty, unit: i.unit })
      }
    }
    for (const ing of toAdd) {
      const r = await repos.items.add(
        listId,
        {
          name: ing.name,
          qty: ing.qty,
          unit: ing.unit,
          note: [ing.note, ing.optional ? 'optional' : null].filter(Boolean).join('; ') || null,
          aisle: ing.aisle,
          sourceApp: event.askedBy.app,
          sourceRef,
          sourceTitle: input.title ?? input.recipe?.title ?? null,
        },
        mergeSource != null ? { mergeSource } : {},
      )
      const prev = r.merged ? before.get(r.item.id) : undefined
      before.set(r.item.id, { qty: r.item.qty, unit: r.item.unit })
      if (prev && prev.qty === r.item.qty && prev.unit === r.item.unit) {
        out.unchanged++
        continue
      }
      out.added.push({ name: r.item.name, qty: r.item.qty, unit: r.item.unit })
    }
    await repos.db.run('INSERT INTO handoff_log (id, type, list_id, applied_at, result) VALUES (?,?,?,?,?)', [event.id, event.action, listId, repos.now(), toJson(out)])
    return out
  })
}

/** Note an event that was not applied (invalid, newer, another type), so it can be told why later. Never blocks a real event with the same id. */
export async function logIgnoredHandoff(repos: Repos, id: string, type: string, reason: string): Promise<void> {
  await repos.db.run('INSERT OR IGNORE INTO handoff_log (id, type, list_id, applied_at, result) VALUES (?,?,?,?,?)', [
    `ignored:${id}`.slice(0, 120),
    type.slice(0, 80),
    null,
    repos.now(),
    toJson({ ok: false, error: reason }),
  ])
}

/** Note an inbox entry that was dropped after too many tries (flock-link rule 4). Never throws on a repeat. */
export async function logDroppedEntry(repos: Repos, entryId: string, type: string, reason: string): Promise<void> {
  await repos.db.run('INSERT OR IGNORE INTO handoff_log (id, type, list_id, applied_at, result) VALUES (?,?,?,?,?)', [
    `dropped:${entryId}`.slice(0, 120),
    type.slice(0, 80),
    null,
    repos.now(),
    toJson({ ok: false, error: reason }),
  ])
}

// ── Views and export ────────────────────────────────────────────────────────

const toExport = (i: Item): ExportItem => ({
  name: i.name, qty: i.qty, unit: i.unit, aisle: i.aisle, note: i.note, priceCents: i.priceCents,
  checked: i.checked, unavailable: i.unavailable, sourceTitle: i.sourceTitle, position: i.position,
})

/** The list as the shopper walks it: open items grouped by the list's store order, then done/not-here. */
export async function listView(repos: Repos, listId: string) {
  const list = await repos.lists.get(listId)
  if (!list) return null
  const items = await repos.items.forList(listId)
  const order = await repos.stores.aisleOrder(list.storeId)
  const labels = list.storeId ? await repos.stores.labels(list.storeId) : {}
  return {
    list,
    aisleOrder: order,
    labels,
    open: groupByAisle(items.filter((i) => !i.checked && !i.unavailable), order),
    unavailable: items.filter((i) => i.unavailable),
    done: items.filter((i) => i.checked),
  }
}

export async function exportList(repos: Repos, listId: string, format: 'csv', o?: ExportOptions): Promise<string | null>
export async function exportList(repos: Repos, listId: string, format: 'text', o?: TextOptions): Promise<string | null>
export async function exportList(repos: Repos, listId: string, format: 'csv' | 'text', o: TextOptions = {}): Promise<string | null> {
  const list = await repos.lists.get(listId)
  if (!list) return null
  const items = (await repos.items.forList(listId)).map(toExport)
  const aisleOrder = o.aisleOrder ?? (await repos.stores.aisleOrder(list.storeId))
  const aisleLabels = o.aisleLabels ?? (list.storeId ? await repos.stores.labels(list.storeId) : undefined)
  const opts = { ...o, aisleOrder, aisleLabels }
  return format === 'csv' ? toCsv(items, opts) : toText(items, { title: list.name, ...opts })
}
