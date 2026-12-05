// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Finishing a shop and undoing it.
 *
 * finishShop writes the trip log row from the ticked items BEFORE clearing them, then clears through `finishTrip` (what was
 * bought goes into the pantry as Have), then ends the walk session. undoFinish puts the shop back: the cleared items come back with
 * their old ticks, the pantry rows as they were, the removed Not here items too, the trip row goes, and the walk session is restored when there was one.
 */
import type { Repos } from '../data/repo'
import { LOCAL } from '../data/keys'
import type { TripTick } from '../data/types'
import { canonicalKey } from '../domain/text'
import { finishTrip, type StockBefore } from './kitchen'
import type { WalkState } from '../features/walk/session'

export interface FinishShopOptions {
  /** What to do with "Not here" items: keep them on the list or remove them. */
  unavailable: 'keep' | 'remove'
  /** The walk session of this list, or null when there was none. */
  walk: WalkState | null
  /** The phone's name (device.name) or null: stamped as checked_by. */
  deviceName: string | null
}

export interface FinishShopResult {
  tripId: string
  cleared: number
  removedUnavailable: number
  /** pantry rows the shop added to or changed */
  stocked: number
}

/** What undoFinish needs beyond the trip row (the trip table has no column for it): local kv `ui.finish.<tripId>`. */
interface UndoRecord {
  listId: string
  removed: string[]
  walk: WalkState | null
  /** the pantry rows the shop created or changed, as they were before */
  stockBefore?: StockBefore[]
}
const undoKey = (tripId: string) => `ui.finish.${tripId}`

/** True when a walk session was started (not just a lone candidate tick) for this list. */
const walkStarted = (w: WalkState | null): w is WalkState & { startedAt: number } => !!w && w.startedAt != null

export async function finishShop(repos: Repos, listId: string, o: FinishShopOptions): Promise<FinishShopResult> {
  return repos.db.transaction(async () => {
    const list = await repos.lists.get(listId)
    const items = await repos.items.forList(listId)
    const ticked = items.filter((i) => i.checked)
    const notHere = items.filter((i) => i.unavailable)
    const now = repos.now()

    const ticks: TripTick[] = ticked.map((i) => ({
      itemId: i.id,
      key: canonicalKey(i.name),
      name: i.name,
      aisle: i.aisle,
      qty: i.qty,
      unit: i.unit,
      at: i.checkedAt ?? now,
    }))
    const earliest = ticks.length ? Math.min(...ticks.map((t) => t.at)) : now
    const started = walkStarted(o.walk)
    const trip = await repos.trips.add({
      listId,
      storeId: list?.storeId ?? null,
      startedAt: started ? o.walk!.startedAt! : earliest,
      finishedAt: now,
      walk: started,
      openAtStart: started ? o.walk!.openAtStart : items.length,
      ticks,
    })

    const r = await finishTrip(repos, listId, { unavailable: o.unavailable })

    const record: UndoRecord = { listId, removed: o.unavailable === 'remove' ? notHere.map((i) => i.id) : [], walk: o.walk, stockBefore: r.stockBefore }
    await repos.local.set(undoKey(trip.id), record)
    await repos.local.remove(LOCAL.walk(listId))
    return { tripId: trip.id, cleared: r.cleared, removedUnavailable: r.removedUnavailable, stocked: r.stocked }
  })
}

/** Restores the trip's ticked items (and the removed Not here ones it recorded) with their old ticks, and removes the trip row. */
export async function undoFinish(repos: Repos, tripId: string): Promise<void> {
  await repos.db.transaction(async () => {
    const trip = await repos.trips.get(tripId)
    if (!trip) return
    const record = await repos.local.get<UndoRecord | null>(undoKey(tripId), null)
    // restore keeps checked and checked_at as they were when the item was cleared, so the old tick comes back untouched
    for (const t of trip.ticks) {
      await repos.items.restore(t.itemId)
      const it = await repos.items.get(t.itemId)
      // a tick that was overwritten elsewhere in the meantime: tick again rather than leave the item open
      if (it && !it.checked) await repos.items.setChecked(t.itemId, true)
    }
    for (const id of record?.removed ?? []) await repos.items.restore(id)
    // the pantry goes back too: rows the shop made are removed, rows it changed get their old values
    for (const b of record?.stockBefore ?? []) {
      if (b.prev) await repos.stock.update(b.id, b.prev)
      else await repos.stock.remove(b.id)
    }
    if (record?.walk) await repos.local.set(LOCAL.walk(trip.listId), record.walk)
    await repos.trips.remove(tripId)
    await repos.local.remove(undoKey(tripId))
  })
}
