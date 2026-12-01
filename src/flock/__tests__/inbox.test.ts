// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { buildActionApply, type PantriAddItemsInput } from '@goose/flock-events'
import type { InboxEntry } from '@goose/flock-link'
import { drainInbox } from '@goose/flock-link/inbox'
import { setup } from '../../data/__tests__/helpers'
import type { Repos } from '../../data/repo'
import { createPantriInbox, recordDroppedEntry } from '../inbox'

const RECPY = 'eu.gooseapps.flock.recpy'
const CERT = 'a'.repeat(64)

const addItems = (o: Partial<PantriAddItemsInput> = {}, id?: string) =>
  buildActionApply<PantriAddItemsInput>({
    action: 'pantri.add_items',
    source: 'recpy',
    issuedAt: 1,
    ...(id ? { id } : {}),
    input: { listId: null, items: [{ name: 'milk', qty: 2, unit: 'l' }, { name: 'apples', qty: 6, unit: null }], subtractStock: false, ...o },
  })

let n = 0
const entry = (ev: unknown, o: Partial<InboxEntry> = {}): InboxEntry => ({
  id: `e${++n}`, event: typeof ev === 'string' ? ev : JSON.stringify(ev), sender: RECPY, cert: CERT, at: 1, peeks: 1, ...o,
})

/** A fake native queue: peek returns what is stored, ack removes. */
function fakeSource(entries: InboxEntry[]) {
  const stored = [...entries]
  return {
    stored,
    peekInbox: () => stored.map((e) => ({ ...e })),
    ack: (ids: string[]) => {
      let c = 0
      for (const id of ids) {
        const i = stored.findIndex((e) => e.id === id)
        if (i >= 0) { stored.splice(i, 1); c++ }
      }
      return c
    },
  }
}

const drain = (src: ReturnType<typeof fakeSource>, inbox: ReturnType<typeof createPantriInbox>) =>
  drainInbox(src, async (e) => { await inbox.receive(e); return 'done' })

describe('Pantri flock inbox', () => {
  it('holds an event from an unknown build until accepted, then applies it to the current list', async () => {
    const { repos } = await setup()
    const inbox = createPantriInbox(repos)
    const src = fakeSource([entry(addItems())])
    await drain(src, inbox)
    expect(src.stored).toHaveLength(0) // held is final: acked
    expect(await inbox.held()).toHaveLength(1)
    expect(await repos.lists.all()).toHaveLength(0) // nothing applied while held
    const rs = await inbox.accept()
    expect(rs).toHaveLength(1)
    expect(rs[0]).toMatchObject({ kind: 'handled', result: { kind: 'applied', from: 'recpy' } })
    const list = (await repos.lists.all())[0]
    expect((await repos.items.forList(list.id)).map((i) => i.name).sort()).toEqual(['apples', 'milk'])
    expect(await inbox.held()).toHaveLength(0)
  })
  it('applies at once after the sender was accepted, and a repeat changes nothing', async () => {
    const { repos } = await setup()
    const inbox = createPantriInbox(repos)
    await inbox.receive(entry(addItems()))
    await inbox.accept()
    const ev = addItems({ items: [{ name: 'eggs', qty: 12, unit: null }] })
    const src = fakeSource([entry(ev), entry(ev)])
    await drain(src, inbox)
    const list = (await repos.lists.all())[0]
    const eggs = (await repos.items.forList(list.id)).filter((i) => i.name === 'eggs')
    expect(eggs).toHaveLength(1)
    expect(eggs[0].qty).toBe(12)
  })
  it('ignores and acks a legacy recpy.shopping_list event', async () => {
    const { repos } = await setup()
    const inbox = createPantriInbox(repos)
    await inbox.receive(entry(addItems()))
    await inbox.accept()
    const legacy = { v: 1, id: 'old-1', type: 'recpy.shopping_list', source: 'recpy', issuedAt: 1, listId: null, items: [{ name: 'tea' }], subtractStock: true }
    const src = fakeSource([entry(legacy)])
    await drain(src, inbox)
    expect(src.stored).toHaveLength(0)
    const list = (await repos.lists.all())[0]
    expect((await repos.items.forList(list.id)).some((i) => i.name === 'tea')).toBe(false)
    expect(await repos.db.get('SELECT id FROM handoff_log WHERE id=?', ['ignored:old-1'])).toBeTruthy()
  })
  it('ignores and acks an event with a newer contract version', async () => {
    const { repos } = await setup()
    const inbox = createPantriInbox(repos)
    await inbox.receive(entry(addItems()))
    await inbox.accept()
    const newer = { ...addItems({ items: [{ name: 'tea', qty: 1, unit: null }] }), av: 99 }
    const src = fakeSource([entry(newer)])
    await drain(src, inbox)
    expect(src.stored).toHaveLength(0)
    const list = (await repos.lists.all())[0]
    expect((await repos.items.forList(list.id)).some((i) => i.name === 'tea')).toBe(false)
  })
  it('acks an invalid event and one that is not JSON', async () => {
    const { repos } = await setup()
    const inbox = createPantriInbox(repos)
    await inbox.receive(entry(addItems()))
    await inbox.accept()
    const bad = { ...addItems(), input: { listId: null, items: [], subtractStock: false } }
    const src = fakeSource([entry(bad), entry('not json')])
    await drain(src, inbox)
    expect(src.stored).toHaveLength(0)
  })
  it('retries after a database error: the entry stays, then applies on the next drain', async () => {
    const { repos } = await setup()
    await createPantriInbox(repos).receive(entry(addItems()))
    await createPantriInbox(repos).accept()
    const broken = { ...repos, lists: { ...repos.lists, get: async () => { throw new Error('db down') }, all: async () => { throw new Error('db down') } } } as unknown as Repos
    const ev = addItems({ items: [{ name: 'bread', qty: 1, unit: null }] })
    const src = fakeSource([entry(ev)])
    const r1 = await drain(src, createPantriInbox(broken))
    expect(r1.retry).toBe(1)
    expect(src.stored).toHaveLength(1)
    await drain(src, createPantriInbox(repos))
    expect(src.stored).toHaveLength(0)
    const list = (await repos.lists.all())[0]
    expect((await repos.items.forList(list.id)).some((i) => i.name === 'bread')).toBe(true)
  })
  it('refuses a sender that is not a flock app Pantri accepts from', async () => {
    const { repos } = await setup()
    const inbox = createPantriInbox(repos)
    const r = await inbox.receive(entry(addItems(), { sender: 'com.evil.app' }))
    expect(r).toMatchObject({ kind: 'refused', reason: 'unknown-sender' })
    expect(await inbox.held()).toHaveLength(0)
  })
  it('ignores an event whose source is not the app that sent it', async () => {
    const { repos } = await setup()
    const inbox = createPantriInbox(repos)
    await inbox.receive(entry(addItems()))
    await inbox.accept()
    const forged = addItems({ items: [{ name: 'forged-tea', qty: 1, unit: null }] }, 'forged-1')
    const src = fakeSource([entry({ ...forged, source: 'nibbl', askedBy: { kind: 'app', app: 'nibbl' } })])
    const r = await drain(src, inbox)
    expect(r.retry).toBe(0)
    expect(src.stored).toHaveLength(0) // acked
    const list = (await repos.lists.all())[0] // the list the priming event made
    expect((await repos.items.forList(list.id)).some((i) => i.name === 'forged-tea')).toBe(false)
    const row = await repos.db.get<{ result: string }>('SELECT result FROM handoff_log WHERE id=?', ['ignored:forged-1'])
    expect(row?.result).toContain('source does not match sender')
  })
  it('records a dropped entry in the log', async () => {
    const { repos } = await setup()
    await recordDroppedEntry(repos, entry(addItems(), { id: 'poison', peeks: 6 }))
    const row = await repos.db.get<{ type: string }>('SELECT type FROM handoff_log WHERE id=?', ['dropped:poison'])
    expect(row?.type).toBe('flock.action.apply')
  })
})
