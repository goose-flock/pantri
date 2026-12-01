// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../data/__tests__/helpers'
import { createShareWith } from '../client'
import { MAX_BACKOFF_MS, POKE_MS, ShareLoop, TICK_MS, type Timers } from '../engine'
import { FakeServer } from './fakeServer'

/** Timers that only run when the test says so. */
function fakeTimers() {
  let nextId = 1
  const pending = new Map<number, { at: number; fn: () => void }>()
  let now = 0
  const timers: Timers = {
    set: (fn, ms) => {
      const id = nextId++
      pending.set(id, { at: now + ms, fn })
      return id
    },
    clear: (h) => void pending.delete(h as number),
  }
  return {
    timers,
    get waiting() {
      return [...pending.values()].map((p) => p.at - now).sort((a, b) => a - b)
    },
    /** Moves time forward and runs what is due, letting promises settle in between. */
    async advance(ms: number) {
      now += ms
      for (const [id, p] of [...pending]) {
        if (p.at <= now) {
          pending.delete(id)
          p.fn()
        }
      }
      await settle()
    },
  }
}
const settle = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve()
  await new Promise((r) => setTimeout(r, 5))
}

async function shared() {
  const server = new FakeServer()
  const a = await setup()
  const list = await a.repos.lists.create({ name: 'Weekly' })
  await a.repos.items.add(list.id, { name: 'milk' })
  await createShareWith(a.repos, server, list.id)
  return { server, a, list }
}

describe('ShareLoop', () => {
  it('a local list stays local and sets no timers', async () => {
    const server = new FakeServer()
    const a = await setup()
    const list = await a.repos.lists.create({ name: 'Mine' })
    const t = fakeTimers()
    const loop = new ShareLoop(a.repos, server, list.id, t.timers)
    loop.start()
    await settle()
    expect(loop.getState().status).toBe('local')
    expect(loop.getState().shared).toBe(false)
    expect(server.calls.sync).toBe(0)
    expect(t.waiting).toEqual([])
    loop.stop()
  })

  it('syncs on start and then every 15 seconds', async () => {
    const { server, a, list } = await shared()
    const t = fakeTimers()
    const loop = new ShareLoop(a.repos, server, list.id, t.timers)
    loop.start()
    await settle()
    expect(server.calls.sync).toBe(1)
    expect(loop.getState()).toMatchObject({ shared: true, status: 'synced', peers: 1 })
    expect(t.waiting).toEqual([TICK_MS])
    await t.advance(TICK_MS)
    expect(server.calls.sync).toBe(2)
    loop.stop()
    expect(t.waiting).toEqual([])
  })

  it('a write pokes one sync 1.5 seconds later, however many writes', async () => {
    const { server, a, list } = await shared()
    const t = fakeTimers()
    const loop = new ShareLoop(a.repos, server, list.id, t.timers)
    loop.start()
    await settle()
    const before = server.calls.sync
    loop.poke()
    loop.poke()
    loop.poke()
    expect(t.waiting).toEqual([POKE_MS])
    await t.advance(POKE_MS)
    expect(server.calls.sync).toBe(before + 1)
    loop.stop()
  })

  it('offline backs off up to 60 seconds and comes back', async () => {
    const { server, a, list } = await shared()
    const t = fakeTimers()
    const loop = new ShareLoop(a.repos, server, list.id, t.timers)
    server.offline = true
    loop.start()
    await settle()
    expect(loop.getState().status).toBe('offline')
    const waits: number[] = []
    for (let i = 0; i < 4; i++) {
      waits.push(t.waiting[0])
      await t.advance(t.waiting[0])
    }
    expect(waits).toEqual([TICK_MS, TICK_MS * 2, MAX_BACKOFF_MS, MAX_BACKOFF_MS])
    server.offline = false
    await t.advance(MAX_BACKOFF_MS)
    expect(loop.getState().status).toBe('synced')
    expect(t.waiting).toEqual([TICK_MS])
    loop.stop()
  })

  it('pause stops the timer and resume syncs at once', async () => {
    const { server, a, list } = await shared()
    const t = fakeTimers()
    const loop = new ShareLoop(a.repos, server, list.id, t.timers)
    loop.start()
    await settle()
    loop.pause()
    expect(t.waiting).toEqual([])
    const before = server.calls.sync
    loop.resume()
    await settle()
    expect(server.calls.sync).toBe(before + 1)
    loop.stop()
  })

  it('a dead share (410) stops polling and keeps saying why', async () => {
    const { server, a, list } = await shared()
    const t = fakeTimers()
    const loop = new ShareLoop(a.repos, server, list.id, t.timers)
    server.destroy([...server.shares.keys()][0])
    loop.start()
    await settle()
    expect(loop.getState().status).toBe('gone')
    expect(t.waiting).toEqual([])
    loop.stop()
  })

  it('requests are serialised: a sync asked for while one runs follows it', async () => {
    const { server, a, list } = await shared()
    const t = fakeTimers()
    const loop = new ShareLoop(a.repos, server, list.id, t.timers)
    loop.start()
    const p1 = loop.syncNow()
    const p2 = loop.syncNow()
    await Promise.all([p1, p2])
    await settle()
    expect(server.calls.sync).toBeLessThanOrEqual(3)
    expect(loop.getState().status).toBe('synced')
    loop.stop()
  })

  it('load reads the link without syncing', async () => {
    const { server, a, list } = await shared()
    const loop = new ShareLoop(a.repos, server, list.id, fakeTimers().timers)
    await loop.load()
    expect(loop.getState()).toMatchObject({ shared: true, status: 'idle' })
    expect(server.calls.sync).toBe(0)
  })

  it('tells subscribers when the state changes', async () => {
    const { server, a, list } = await shared()
    const loop = new ShareLoop(a.repos, server, list.id, fakeTimers().timers)
    let n = 0
    const off = loop.subscribe(() => n++)
    await loop.syncNow()
    expect(n).toBeGreaterThanOrEqual(2) // syncing, then synced
    off()
  })
})
