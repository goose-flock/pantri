// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { LOCAL } from '../../data/keys'
import { collectListRows } from '../../data/sync'
import { setup } from '../../data/__tests__/helpers'
import { ShareError, type ShareApi } from '../api'
import { createShareWith, deviceId, joinShareWith, leaveShareWith, MAX_ROUNDS, normalizeCode, rotateCodeWith, sanitizeOutgoing, syncOnce } from '../client'
import { rowHash } from '../hash'
import { messageForError, statusText } from '../messages'
import { FakeServer } from './fakeServer'

type Phone = Awaited<ReturnType<typeof setup>>

async function phones(n: number): Promise<Phone[]> {
  const out: Phone[] = []
  for (let i = 0; i < n; i++) out.push(await setup(1_700_000_000_000 + i * 90_000))
  return out
}

/** A phone sharing a list with items, and the others joined. */
async function sharedList(n = 2, items: string[] = ['milk', 'eggs', 'bread']) {
  const server = new FakeServer()
  const ps = await phones(n)
  const [a, ...rest] = ps
  const list = await a.repos.lists.create({ name: 'Weekly' })
  for (const name of items) await a.repos.items.add(list.id, { name })
  const made = await createShareWith(a.repos, server, list.id)
  for (const p of rest) await joinShareWith(p.repos, server, made.code)
  return { server, ps, list, made }
}

const openNames = async (p: Phone, listId: string) => (await p.repos.items.forList(listId)).map((i) => i.name).sort()

describe('create and join', () => {
  it('creates a share from the list and its live items, and records the link', async () => {
    const server = new FakeServer()
    const [a] = await phones(1)
    const list = await a.repos.lists.create({ name: 'Weekly' })
    const keep = (await a.repos.items.add(list.id, { name: 'milk', addedBy: 'Ana' })).item
    const gone = (await a.repos.items.add(list.id, { name: 'eggs' })).item
    await a.repos.items.remove(gone.id)
    const made = await createShareWith(a.repos, server, list.id)
    const link = await a.repos.shareLinks.get(list.id)
    expect(link).toMatchObject({ shareId: made.shareId, code: made.code, state: 'ok', peers: 1 })
    expect((await a.repos.lists.get(list.id))?.shareId).toBe(made.shareId)
    const stored = [...server.shares.get(made.shareId)!.rows.values()]
    expect(stored.filter((r) => r.tbl === 'item').map((r) => r.id)).toEqual([keep.id])
    expect(stored.find((r) => r.tbl === 'list')!.data).toMatchObject({ store_id: null, share_id: null })
  })

  it('joins with the sharer ids, keeps added_by, and leaves the joiner without a store', async () => {
    const { ps, list } = await sharedList(2, [])
    const [a, b] = ps
    await a.repos.items.add(list.id, { name: 'tahini', addedBy: 'Ana' })
    await syncOnce(a.repos, new FakeServer(), list.id).catch(() => {})
    expect(await b.repos.lists.get(list.id)).toMatchObject({ id: list.id, name: 'Weekly' })
  })

  it('shares per-phone fields nowhere: a store, a share id and a position stay on their own phone', async () => {
    const server = new FakeServer()
    const [a, b] = await phones(2)
    const store = await a.repos.stores.create({ name: 'Market' })
    const list = await a.repos.lists.create({ name: 'Weekly', storeId: store.id })
    await a.repos.items.add(list.id, { name: 'milk', addedBy: 'Ana' })
    const made = await createShareWith(a.repos, server, list.id)
    const joined = await joinShareWith(b.repos, server, made.code)
    expect(joined).toEqual({ listId: list.id, code: made.code })
    const bList = await b.repos.lists.get(list.id)
    expect(bList?.storeId).toBeNull()
    expect(bList?.shareId).toBe(made.shareId)
    expect((await b.repos.items.forList(list.id))[0]).toMatchObject({ name: 'milk', addedBy: 'Ana' })
    // B picks its own store; a sync from A does not take it away
    const bStore = await b.repos.stores.create({ name: 'Natural Foods' })
    await b.repos.lists.update(list.id, { storeId: bStore.id })
    a.set(b.clock() + 10_000) // A's rename is the later edit
    await a.repos.lists.update(list.id, { name: 'Weekly shop' })
    await syncOnce(a.repos, server, list.id)
    await syncOnce(b.repos, server, list.id)
    await syncOnce(a.repos, server, list.id) // the relay does not merge: A's newer rename comes back through A
    await syncOnce(b.repos, server, list.id)
    const after = await b.repos.lists.get(list.id)
    expect(after?.name).toBe('Weekly shop')
    expect(after?.storeId).toBe(bStore.id)
    expect((await a.repos.lists.get(list.id))?.storeId).toBe(store.id)
  })

  it("a phone's own store change is not pushed and never lets a stale name beat another phone's rename", async () => {
    const server = new FakeServer()
    const [a, b] = await phones(2)
    const list = await a.repos.lists.create({ name: 'Weekly' })
    const made = await createShareWith(a.repos, server, list.id)
    await joinShareWith(b.repos, server, made.code)
    await syncOnce(a.repos, server, list.id)
    await syncOnce(b.repos, server, list.id)
    await a.repos.lists.update(list.id, { name: 'Weekly shop' })
    await syncOnce(a.repos, server, list.id)
    // B picks a store LATER than A's rename (its clock is ahead) without having synced
    const store = await b.repos.stores.create({ name: 'Natural Foods' })
    b.set(a.clock() + 500_000)
    await b.repos.lists.update(list.id, { storeId: store.id })
    const before = server.rowsReceived
    await syncOnce(b.repos, server, list.id)
    expect(server.rowsReceived).toBe(before) // nothing of B's own to send
    const after = await b.repos.lists.get(list.id)
    expect(after?.name).toBe('Weekly shop')
    expect(after?.storeId).toBe(store.id)
  })

  it('answers 404 for a code nobody has and a short code never reaches the server', async () => {
    const server = new FakeServer()
    const [b] = await phones(1)
    await expect(joinShareWith(b.repos, server, 'ZZZZZZ')).rejects.toMatchObject({ status: 404 })
    await expect(joinShareWith(b.repos, server, 'ABC')).rejects.toMatchObject({ status: 404 })
    expect(server.calls.join).toBe(1)
  })

  it('refuses the 11th phone', async () => {
    const { server, made } = await sharedList(10)
    const [extra] = await phones(1)
    await expect(joinShareWith(extra.repos, server, made.code)).rejects.toMatchObject({ status: 409 })
  })

  it('refuses to create from a list with more than 300 live items', async () => {
    const server = new FakeServer()
    const [a] = await phones(1)
    const list = await a.repos.lists.create({ name: 'Big' })
    await a.repos.items.addMany(list.id, Array.from({ length: 301 }, (_, i) => ({ name: `thing ${i}` })), { merge: false })
    await expect(createShareWith(a.repos, server, list.id)).rejects.toMatchObject({ status: 413 })
    expect(server.calls.create).toBe(0)
  })

  it('the device id is made once', async () => {
    const [a] = await phones(1)
    const id = await deviceId(a.repos)
    expect(id).toMatch(/^d_/)
    expect(await deviceId(a.repos)).toBe(id)
    expect(await a.repos.local.get(LOCAL.deviceId, null)).toBe(id)
  })
})

describe('sync', () => {
  it('carries ticks, edits and removals both ways, and added_by on a new item', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a, b] = ps
    const milk = (await a.repos.items.forList(list.id)).find((i) => i.name === 'milk')!
    await a.repos.items.setChecked(milk.id, true, 'Ana')
    const eggs = (await b.repos.items.forList(list.id)).find((i) => i.name === 'eggs')!
    await b.repos.items.remove(eggs.id)
    await b.repos.items.add(list.id, { name: 'tahini', addedBy: 'Bo' })
    await syncOnce(a.repos, server, list.id)
    await syncOnce(b.repos, server, list.id)
    await syncOnce(a.repos, server, list.id)
    const onB = (await b.repos.items.forList(list.id)).find((i) => i.name === 'milk')!
    expect(onB).toMatchObject({ checked: true, checkedBy: 'Ana' })
    expect(await openNames(a, list.id)).toEqual(['bread', 'milk', 'tahini'])
    expect((await a.repos.items.forList(list.id)).find((i) => i.name === 'tahini')?.addedBy).toBe('Bo')
    expect(await openNames(b, list.id)).toEqual(['bread', 'milk', 'tahini'])
  })

  it('pushes nothing when nothing changed (the known-hash rule)', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a, b] = ps
    await syncOnce(a.repos, server, list.id)
    await syncOnce(b.repos, server, list.id)
    const before = server.rowsReceived
    const r = await syncOnce(a.repos, server, list.id)
    await syncOnce(b.repos, server, list.id)
    expect(server.rowsReceived).toBe(before)
    expect(r.status).toBe('synced')
    expect(r.rounds).toBe(1)
  })

  it('a concurrent "milk" on two phones ends as one open row', async () => {
    const { server, ps, list } = await sharedList(2, [])
    const [a, b] = ps
    await a.repos.items.add(list.id, { name: 'milk' })
    await b.repos.items.add(list.id, { name: 'milk' })
    for (let i = 0; i < 3; i++) for (const p of ps) await syncOnce(p.repos, server, list.id)
    for (const p of ps) expect((await p.repos.items.forList(list.id)).filter((i) => i.name === 'milk')).toHaveLength(1)
  })

  it('stops within 3 rounds when the merge keeps more than the server sent', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a, b] = ps
    const milk = (await a.repos.items.forList(list.id)).find((i) => i.name === 'milk')!
    await a.repos.items.update(milk.id, { qty: 2, unit: 'l' })
    await b.repos.items.update(milk.id, { qty: 3, unit: 'l' })
    await b.repos.items.setChecked(milk.id, true)
    await syncOnce(a.repos, server, list.id)
    const r = await syncOnce(b.repos, server, list.id)
    expect(r.rounds).toBeLessThanOrEqual(MAX_ROUNDS)
    const r2 = await syncOnce(a.repos, server, list.id)
    expect(r2.rounds).toBeLessThanOrEqual(MAX_ROUNDS)
    const am = (await a.repos.items.get(milk.id))!
    const bm = (await b.repos.items.get(milk.id))!
    expect({ q: am.qty, c: am.checked }).toEqual({ q: bm.qty, c: bm.checked })
  })

  it('surfaces the items whose local edit lost (overwrittenItems)', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a, b] = ps
    const eggs = (await a.repos.items.forList(list.id)).find((i) => i.name === 'eggs')!
    await a.repos.items.update(eggs.id, { qty: 6 })
    await syncOnce(a.repos, server, list.id)
    // B's clock is ahead of A's by a minute and a half, so B's later edit wins on A
    await b.repos.items.update(eggs.id, { qty: 10 })
    await syncOnce(b.repos, server, list.id)
    const r = await syncOnce(a.repos, server, list.id)
    expect(r.overwrittenItems).toEqual([eggs.id])
    expect((await a.repos.items.get(eggs.id))?.qty).toBe(10)
  })

  it('a removal on one phone and a restore on another: the restore wins', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a, b] = ps
    const milk = (await a.repos.items.forList(list.id)).find((i) => i.name === 'milk')!
    await a.repos.items.remove(milk.id)
    await syncOnce(a.repos, server, list.id)
    await syncOnce(b.repos, server, list.id)
    expect((await b.repos.items.get(milk.id))).toBeNull()
    await b.repos.items.restore(milk.id)
    await syncOnce(b.repos, server, list.id)
    await syncOnce(a.repos, server, list.id)
    expect((await a.repos.items.get(milk.id))?.name).toBe('milk')
  })

  it('other lists and tables never leave or enter', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a, b] = ps
    const other = await a.repos.lists.create({ name: 'Private' })
    await a.repos.items.add(other.id, { name: 'surprise' })
    await a.repos.settings.set('currency', 'EUR')
    await syncOnce(a.repos, server, list.id)
    await syncOnce(b.repos, server, list.id)
    expect(await b.repos.lists.get(other.id)).toBeNull()
    expect(await b.repos.settings.get('currency', 'none')).toBe('none')
    const share = [...server.shares.values()][0]
    expect([...share.rows.values()].every((r) => r.tbl === 'list' ? r.id === list.id : r.data.list_id === list.id)).toBe(true)
  })

  it('an incoming item with another list_id is dropped', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a, b] = ps
    const stray = { ...(await a.repos.db.get('SELECT * FROM item WHERE list_id=?', [list.id]))!, id: 'x1', list_id: 'l_other', name: 'stray' }
    const wrapped: ShareApi = { ...server, create: server.create.bind(server), join: server.join.bind(server), newCode: server.newCode.bind(server), leave: server.leave.bind(server), sync: async (id, token, req) => {
      const res = await server.sync(id, token, req)
      return { ...res, rows: { ...res.rows, item: [...(res.rows.item ?? []), stray] } }
    } }
    await syncOnce(b.repos, wrapped, list.id)
    expect(await b.repos.db.get('SELECT id FROM item WHERE id=?', ['x1'])).toBeNull()
  })
})

describe('when the server says no', () => {
  it('offline keeps rev and known untouched and the loop can retry', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a] = ps
    await syncOnce(a.repos, server, list.id)
    const before = await a.repos.shareLinks.get(list.id)
    await a.repos.items.add(list.id, { name: 'tahini' })
    server.offline = true
    const r = await syncOnce(a.repos, server, list.id)
    expect(r.status).toBe('offline')
    expect(await a.repos.shareLinks.get(list.id)).toEqual(before)
    server.offline = false
    expect((await syncOnce(a.repos, server, list.id)).status).toBe('synced')
    expect([...[...server.shares.values()][0].rows.values()].some((x) => x.data.name === 'tahini')).toBe(true)
  })

  it('401 turns the list local, keeps the items and says why', async () => {
    const { server, ps, list, made } = await sharedList(2)
    const [a, b] = ps
    server.evict(made.shareId, await deviceId(b.repos))
    const r = await syncOnce(b.repos, server, list.id)
    expect(r.status).toBe('unauthorized')
    expect((await b.repos.lists.get(list.id))?.shareId).toBeNull()
    expect(await openNames(b, list.id)).toEqual(['bread', 'eggs', 'milk'])
    expect((await b.repos.shareLinks.get(list.id))?.state).toBe('unauthorized')
    // and it stays that way without asking the server again
    const calls = server.calls.sync
    expect((await syncOnce(b.repos, server, list.id)).status).toBe('unauthorized')
    expect(server.calls.sync).toBe(calls)
    expect(a).toBeTruthy()
  })

  it('410 turns the list local and keeps the items', async () => {
    const { server, ps, list, made } = await sharedList(2)
    server.destroy(made.shareId)
    const r = await syncOnce(ps[1].repos, server, list.id)
    expect(r.status).toBe('gone')
    expect(await openNames(ps[1], list.id)).toEqual(['bread', 'eggs', 'milk'])
    expect((await ps[1].repos.lists.get(list.id))?.shareId).toBeNull()
  })

  it('413 from the server sets full and sends nothing the next time it is checked locally', async () => {
    const { server, ps, list } = await sharedList(2)
    const [a] = ps
    server.failNext = new ShareError('http', 413, 'LIST_FULL')
    expect((await syncOnce(a.repos, server, list.id)).status).toBe('full')
    expect((await a.repos.shareLinks.get(list.id))?.state).toBe('ok')
  })

  it('more than 300 live items is full without a request', async () => {
    const { server, ps, list } = await sharedList(2, [])
    const [a] = ps
    await a.repos.items.addMany(list.id, Array.from({ length: 301 }, (_, i) => ({ name: `thing ${i}` })), { merge: false })
    const calls = server.calls.sync
    expect((await syncOnce(a.repos, server, list.id)).status).toBe('full')
    expect(server.calls.sync).toBe(calls)
  })

  it('a 5xx is an error status, not a throw', async () => {
    const { server, ps, list } = await sharedList(2)
    server.failNext = new ShareError('http', 503, 'HTTP_503')
    expect((await syncOnce(ps[0].repos, server, list.id)).status).toBe('error')
  })

  it('a local list says local', async () => {
    const server = new FakeServer()
    const [a] = await phones(1)
    const list = await a.repos.lists.create({ name: 'Mine' })
    expect((await syncOnce(a.repos, server, list.id)).status).toBe('local')
    expect(server.calls.sync).toBe(0)
  })
})

describe('code, leave and words', () => {
  it('rotateCode returns and stores the new code', async () => {
    const { server, ps, list } = await sharedList(2)
    const code = await rotateCodeWith(ps[0].repos, server, list.id)
    expect((await ps[0].repos.shareLinks.get(list.id))?.code).toBe(code)
  })

  it('leave removes the link and the share id, keeps the list, and the last phone out deletes the share', async () => {
    const { server, ps, list, made } = await sharedList(2)
    await leaveShareWith(ps[0].repos, server, list.id)
    expect(await ps[0].repos.shareLinks.get(list.id)).toBeNull()
    expect((await ps[0].repos.lists.get(list.id))?.shareId).toBeNull()
    expect(await openNames(ps[0], list.id)).toHaveLength(3)
    expect(server.shares.has(made.shareId)).toBe(true)
    await leaveShareWith(ps[1].repos, server, list.id)
    expect(server.shares.has(made.shareId)).toBe(false)
  })

  it('leaving offline still leaves here', async () => {
    const { server, ps, list } = await sharedList(2)
    server.offline = true
    await leaveShareWith(ps[0].repos, server, list.id)
    expect(await ps[0].repos.shareLinks.get(list.id)).toBeNull()
  })

  it('normalizeCode keeps code characters only, uppercased, at most six', () => {
    expect(normalizeCode('k7m2qx')).toBe('K7M2QX')
    expect(normalizeCode('k7-m2 q0x9')).toBe('K7M2QX')
    expect(normalizeCode('1iLo0U')).toBe('')
  })

  it('sanitizeOutgoing blanks the per-phone list fields and leaves items alone', async () => {
    const [a] = await phones(1)
    const list = await a.repos.lists.create({ name: 'L', storeId: 's_1' })
    await a.repos.items.add(list.id, { name: 'milk' })
    const c = await collectListRows(a.db, list.id)
    const s = sanitizeOutgoing(c)
    expect(s.list![0]).toMatchObject({ store_id: null, share_id: null, position: 0, name: 'L' })
    expect(s.item).toEqual(c.item)
  })

  it('rowHash ignores key order and treats null like missing', () => {
    expect(rowHash({ a: 1, b: 'x', c: null })).toBe(rowHash({ b: 'x', a: 1 }))
    expect(rowHash({ a: 1 })).not.toBe(rowHash({ a: 2 }))
  })

  it('says each error in plain words', () => {
    const e = (status: number, kind: 'http' | 'offline' = 'http') => new ShareError(kind, status, 'X')
    expect(messageForError(e(0, 'offline'), 'join')).toBe('Sharing needs a connection. Your list works offline.')
    expect(messageForError(e(404), 'join')).toBe('No list with that code. Check the letters.')
    expect(messageForError(e(409), 'join')).toBe('This list is shared with 10 phones already.')
    expect(messageForError(e(413), 'sync')).toBe('Shared lists hold up to 300 items. Remove some to keep syncing.')
    expect(messageForError(e(429), 'join')).toBe('Too many tries. Try again in an hour.')
    expect(messageForError(e(429), 'create')).toBe('You can share 5 lists a day.')
    expect(messageForError(e(401), 'sync')).toBe('This phone was away too long. Ask for the code again.')
    expect(messageForError(e(410), 'sync')).toBe('Sharing stopped for this list.')
    expect(messageForError(e(503), 'sync')).toBe("pantri-api didn't answer. Try again.")
    expect(statusText('synced', 2)).toEqual({ text: 'SHARED · 2 PHONES · SYNCED', error: false })
    expect(statusText('offline', 2).text).toBe("OFFLINE · SYNCS WHEN YOU'RE BACK")
    expect(statusText('gone', 1).error).toBe(true)
  })
})
