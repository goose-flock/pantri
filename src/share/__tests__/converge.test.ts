// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { Row } from '../../data/db'
import { setup } from '../../data/__tests__/helpers'
import { createShareWith, joinShareWith, MAX_ROUNDS, syncOnce } from '../client'
import { ShareError, type ShareApi } from '../api'
import { FakeServer } from './fakeServer'

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NAMES = ['milk', 'eggs', 'bread', 'rice', 'tahini', 'apples', 'Milk', 'egg']

async function state(p: Awaited<ReturnType<typeof setup>>, listId: string): Promise<string> {
  const norm = (r: Row) => JSON.stringify(Object.keys(r).sort().filter((k) => r[k] !== null).map((k) => [k, r[k]]))
  const items = await p.db.all('SELECT * FROM item WHERE list_id=? ORDER BY id', [listId])
  const list = await p.db.all('SELECT id,name,due_at,archived,deleted FROM list WHERE id=?', [listId])
  return JSON.stringify([list.map(norm), items.map(norm)])
}

describe('convergence', () => {
  it('two and three phones converge after any interleaving of edits, ticks, Not heres, deletes, restores and offline periods (200 runs)', async () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed)
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]
      const n = seed % 2 === 0 ? 2 : 3
      const server = new FakeServer()
      const ps = await Promise.all(Array.from({ length: n }, (_, i) => setup(1_700_000_000_000 + i * 37_000 + seed)))
      const down = new Set<number>()
      const api = (i: number): ShareApi => ({
        create: (q) => server.create(q),
        join: (q) => server.join(q),
        newCode: (a, b) => server.newCode(a, b),
        leave: (a, b) => server.leave(a, b),
        sync: (a, b, q) => (down.has(i) ? Promise.reject(new ShareError('offline', 0, 'OFFLINE')) : server.sync(a, b, q)),
      })
      const list = await ps[0].repos.lists.create({ name: 'Weekly' })
      for (const name of ['milk', 'eggs']) await ps[0].repos.items.add(list.id, { name })
      const made = await createShareWith(ps[0].repos, api(0), list.id)
      for (let i = 1; i < n; i++) await joinShareWith(ps[i].repos, api(i), made.code)

      for (let step = 0; step < 30; step++) {
        const i = Math.floor(r() * n)
        const p = ps[i]
        const rows = await p.db.all<{ id: string; deleted: number }>('SELECT id, deleted FROM item WHERE list_id=?', [list.id])
        const live = rows.filter((x) => !x.deleted)
        const dead = rows.filter((x) => x.deleted)
        const op = r()
        if (op < 0.2) await p.repos.items.add(list.id, { name: pick(NAMES), qty: Math.ceil(r() * 3), unit: pick(['l', null, 'kg']), addedBy: `P${i}` })
        else if (op < 0.35 && live.length) await p.repos.items.setChecked(pick(live).id, r() < 0.7, `P${i}`)
        else if (op < 0.45 && live.length) await p.repos.items.setUnavailable(pick(live).id, true, `P${i}`)
        else if (op < 0.55 && live.length) await p.repos.items.update(pick(live).id, { qty: Math.ceil(r() * 9) })
        else if (op < 0.62 && live.length) await p.repos.items.update(pick(live).id, { name: pick(NAMES) })
        else if (op < 0.7 && live.length) await p.repos.items.remove(pick(live).id)
        else if (op < 0.75 && dead.length) await p.repos.items.restore(pick(dead).id)
        else if (op < 0.78) await p.repos.lists.update(list.id, { name: pick(['Weekly', 'Party', 'Shop']) })
        else if (op < 0.84) {
          if (down.has(i)) down.delete(i)
          else down.add(i)
        } else await syncOnce(p.repos, api(i), list.id)
      }

      down.clear()
      for (let round = 0; round < 6; round++) for (let i = 0; i < n; i++) {
        const res = await syncOnce(ps[i].repos, api(i), list.id)
        expect(res.rounds, `seed ${seed}`).toBeLessThanOrEqual(MAX_ROUNDS)
      }
      const states = await Promise.all(ps.map((p) => state(p, list.id)))
      for (let i = 1; i < n; i++) expect(states[i], `seed ${seed}, phone ${i}`).toBe(states[0])
      // (the list row's own updated_at is left out of the comparison on purpose: a phone's own store or position change bumps it and never travels)
      // and once converged, a sync sends nothing
      const before = server.rowsReceived
      for (let i = 0; i < n; i++) await syncOnce(ps[i].repos, api(i), list.id)
      expect(server.rowsReceived, `seed ${seed}`).toBe(before)
    }
  }, 120_000)
})
