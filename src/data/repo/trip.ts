// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The local trip log (table trip, never synced): one row per finished shop. It feeds walk-order learning and the learned
 * "Usual" staples. Rows are written through finishShop.
 */
import type { Db } from '../db'
import { fromJson, newId, toJson } from './base'
import { num, text } from './util'
import type { Trip, TripTick } from '../types'

const toTrip = (r: Record<string, unknown>): Trip => ({
  id: r.id as string,
  listId: r.list_id as string,
  storeId: text(r.store_id),
  startedAt: Number(r.started_at),
  finishedAt: Number(r.finished_at),
  walk: r.walk === 1 || r.walk === true,
  openAtStart: num(r.open_at_start) ?? 0,
  ticks: fromJson<TripTick[]>(r.ticks, []),
  decision: r.decision === 'saved' || r.decision === 'kept' ? r.decision : null,
})

export type TripDraft = Omit<Trip, 'id' | 'decision'> & { id?: string; decision?: Trip['decision'] }

export function createTripRepo(db: Db) {
  async function add(t: TripDraft): Promise<Trip> {
    const id = t.id ?? newId('t_')
    await db.run(
      `INSERT INTO trip (id, list_id, store_id, started_at, finished_at, walk, open_at_start, ticks, decision) VALUES (?,?,?,?,?,?,?,?,?)`,
      [id, t.listId, t.storeId, t.startedAt, t.finishedAt, t.walk ? 1 : 0, t.openAtStart, toJson(t.ticks), t.decision ?? null],
    )
    return (await get(id))!
  }
  async function get(id: string): Promise<Trip | null> {
    const r = await db.get('SELECT * FROM trip WHERE id=?', [id])
    return r ? toTrip(r) : null
  }
  /** Newest first. */
  async function forStore(storeId: string, limit = 20): Promise<Trip[]> {
    return (await db.all('SELECT * FROM trip WHERE store_id=? ORDER BY finished_at DESC, id DESC LIMIT ?', [storeId, limit])).map(toTrip)
  }
  /** Newest first. */
  async function forList(listId: string, limit = 20): Promise<Trip[]> {
    return (await db.all('SELECT * FROM trip WHERE list_id=? ORDER BY finished_at DESC, id DESC LIMIT ?', [listId, limit])).map(toTrip)
  }
  async function setDecision(id: string, decision: 'saved' | 'kept'): Promise<boolean> {
    return (await db.run('UPDATE trip SET decision=? WHERE id=?', [decision, id])).changes > 0
  }
  async function remove(id: string): Promise<boolean> {
    return (await db.run('DELETE FROM trip WHERE id=?', [id])).changes > 0
  }
  return { add, get, forStore, forList, setDecision, remove }
}
export type TripRepo = ReturnType<typeof createTripRepo>
