// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { openMigrated } from '@goose/data-core'
import { openNodeMemoryDb } from '@goose/data-core/node'
import { migrate } from '../db'
import { MIGRATIONS, SYNC_TABLES } from '../schema'
import { collectChanges, applyChanges } from '../sync'
import { mergeItemRow, type ItemRow } from '../../domain/merge'
import { setup } from './helpers'
import { resolveCurrentList, DEFAULT_LIST_NAME } from '../current'
import { LOCAL } from '../keys'

const cols = async (db: { all: <T>(sql: string) => Promise<T[]> }, t: string) => (await db.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name)

describe('migration 3: local state', () => {
  it('upgrades a version 2 database: three local tables, item.added_by null on old rows', async () => {
    const db = await openMigrated(openNodeMemoryDb, MIGRATIONS.filter((m) => m.version <= 2))
    await db.run(
      "INSERT INTO item (id, list_id, name, normalized_name, aisle, created_at, updated_at, content_updated_at) VALUES ('i1','l1','Milk','milk','dairy',1,1,1)",
    )
    expect((await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(2)
    expect(await migrate(db)).toBe(3)
    const tables = (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")).map((t) => t.name)
    expect(tables).toEqual(expect.arrayContaining(['local_kv', 'share_link', 'trip']))
    expect(await cols(db, 'item')).toContain('added_by')
    expect((await db.get<{ added_by: string | null }>("SELECT added_by FROM item WHERE id='i1'"))?.added_by).toBeNull()
    expect(await cols(db, 'trip')).toEqual(['id', 'list_id', 'store_id', 'started_at', 'finished_at', 'walk', 'open_at_start', 'ticks', 'decision'])
    expect(await cols(db, 'share_link')).toEqual(['list_id', 'share_id', 'code', 'token', 'rev', 'known', 'peers', 'last_sync_at', 'state'])
  })

  it('keeps the local tables out of SYNC_TABLES and out of collectChanges, and carries added_by', async () => {
    expect(SYNC_TABLES).toHaveLength(9)
    for (const t of ['local_kv', 'share_link', 'trip']) expect(SYNC_TABLES as readonly string[]).not.toContain(t)
    const { db, repos } = await setup()
    const list = await repos.lists.create({ name: 'Weekly' })
    await repos.items.add(list.id, { name: 'Milk', addedBy: 'Ana' })
    await repos.local.set(LOCAL.deviceName, 'Ana')
    await repos.trips.add({ listId: list.id, storeId: null, startedAt: 1, finishedAt: 2, walk: false, openAtStart: 0, ticks: [] })
    await repos.shareLinks.put({ listId: list.id, shareId: 's', code: 'ABCDEF', token: 't', rev: 0, known: {}, peers: 1, lastSyncAt: null, state: 'ok' })
    const changes = await collectChanges(db, 0)
    expect(Object.keys(changes).sort()).toEqual(['item', 'list'])
    expect(changes.item?.[0].added_by).toBe('Ana')
  })

  it('added_by survives a sync round trip and travels with the winning row', async () => {
    const a = await setup()
    const b = await setup()
    const list = await a.repos.lists.create({ name: 'Weekly' })
    const { item } = await a.repos.items.add(list.id, { name: 'Milk', addedBy: 'Ana' })
    await applyChanges(b.db, await collectChanges(a.db, 0))
    expect((await b.repos.items.get(item.id))?.addedBy).toBe('Ana')
  })
})

describe('items.add and addedBy', () => {
  it('writes added_by on add and addMany; null by default', async () => {
    const { repos } = await setup()
    const list = await repos.lists.create({ name: 'Weekly' })
    expect((await repos.items.add(list.id, { name: 'Eggs' })).item.addedBy).toBeNull()
    expect((await repos.items.add(list.id, { name: 'Milk', addedBy: 'Ana' })).item.addedBy).toBe('Ana')
    const many = await repos.items.addMany(list.id, [{ name: 'Rice', addedBy: 'Bo' }, { name: 'Tea' }])
    expect(many.map((r) => r.item.addedBy)).toEqual(['Bo', null])
  })
})

describe('items.restore', () => {
  it('brings back a removed item and stamps the content clock', async () => {
    const { repos, db } = await setup()
    const list = await repos.lists.create({ name: 'Weekly' })
    const { item } = await repos.items.add(list.id, { name: 'Milk' })
    expect(await repos.items.restore(item.id)).toBe(false) // live rows are left alone
    await repos.items.remove(item.id)
    expect(await repos.items.get(item.id)).toBeNull()
    const gone = await db.get<ItemRow>('SELECT * FROM item WHERE id=?', [item.id])
    expect(await repos.items.restore(item.id)).toBe(true)
    const back = await db.get<ItemRow>('SELECT * FROM item WHERE id=?', [item.id])
    expect(back?.deleted).toBe(0)
    expect(back!.content_updated_at!).toBeGreaterThan(gone!.content_updated_at!)
    expect(await repos.items.restore('nope')).toBe(false)
  })

  it('restores after the ticked items were cleared (Undo of a finish)', async () => {
    const { repos } = await setup()
    const list = await repos.lists.create({ name: 'Weekly' })
    const { item } = await repos.items.add(list.id, { name: 'Milk' })
    await repos.items.setChecked(item.id, true, 'Ana')
    await repos.items.clearChecked(list.id)
    expect(await repos.items.get(item.id)).toBeNull()
    expect(await repos.items.restore(item.id)).toBe(true)
    expect((await repos.items.get(item.id))?.checked).toBe(true)
  })

  it('a restore beats the delete on another phone (merge rule 3)', async () => {
    const a = await setup()
    const b = await setup()
    const list = await a.repos.lists.create({ name: 'Weekly' })
    const { item } = await a.repos.items.add(list.id, { name: 'Milk' })
    await applyChanges(b.db, await collectChanges(a.db, 0))
    await b.repos.items.remove(item.id)
    await a.repos.items.remove(item.id)
    a.set(b.clock() + 60_000)
    await a.repos.items.restore(item.id)
    const ra = await a.db.get<ItemRow>('SELECT * FROM item WHERE id=?', [item.id])
    const rb = await b.db.get<ItemRow>('SELECT * FROM item WHERE id=?', [item.id])
    expect(mergeItemRow(rb!, ra!).deleted).toBe(0)
    expect(mergeItemRow(ra!, rb!).deleted).toBe(0)
    await applyChanges(b.db, await collectChanges(a.db, 0))
    expect((await b.repos.items.get(item.id))?.name).toBe('Milk')
  })
})

describe('repos.local', () => {
  it('gets with a fallback, sets, removes; keys must be namespaced', async () => {
    const { repos } = await setup()
    expect(await repos.local.get('hint.slip', false)).toBe(false)
    await repos.local.set('hint.slip', true)
    await repos.local.set('walk.l_1', { listId: 'l_1', active: true })
    expect(await repos.local.get('hint.slip', false)).toBe(true)
    expect(await repos.local.get('walk.l_1', null)).toEqual({ listId: 'l_1', active: true })
    await repos.local.set('hint.slip', false)
    expect(await repos.local.get('hint.slip', true)).toBe(false)
    await repos.local.remove('hint.slip')
    expect(await repos.local.get('hint.slip', 'gone')).toBe('gone')
    await expect(repos.local.set('slip', 1)).rejects.toThrow()
    await expect(repos.local.get('coach.weekTurn', 1)).rejects.toThrow()
  })

  it('resolveCurrentList creates "Shopping list" once and keeps the current list', async () => {
    const { repos } = await setup()
    const first = await resolveCurrentList(repos)
    expect(first.name).toBe(DEFAULT_LIST_NAME)
    const second = await repos.lists.create({ name: 'Party' })
    await repos.local.set(LOCAL.currentList, second.id)
    expect((await resolveCurrentList(repos)).id).toBe(second.id)
    await repos.lists.remove(second.id)
    expect((await resolveCurrentList(repos)).id).toBe(first.id)
    expect(await repos.lists.all()).toHaveLength(1)
  })
})

describe('repos.shareLinks and repos.trips', () => {
  it('share links: put, get, patch, all, remove', async () => {
    const { repos } = await setup()
    expect(await repos.shareLinks.get('l1')).toBeNull()
    await repos.shareLinks.put({ listId: 'l1', shareId: 's1', code: 'K7M2QX', token: 'tok', rev: 0, known: {}, peers: 1, lastSyncAt: null, state: 'ok' })
    expect(await repos.shareLinks.patch('l1', { rev: 4, known: { 'item:i1': 'abc' }, peers: 2, lastSyncAt: 9 })).toBe(true)
    expect(await repos.shareLinks.patch('nope', { rev: 1 })).toBe(false)
    expect(await repos.shareLinks.get('l1')).toEqual({ listId: 'l1', shareId: 's1', code: 'K7M2QX', token: 'tok', rev: 4, known: { 'item:i1': 'abc' }, peers: 2, lastSyncAt: 9, state: 'ok' })
    expect(await repos.shareLinks.all()).toHaveLength(1)
    await repos.shareLinks.remove('l1')
    expect(await repos.shareLinks.all()).toEqual([])
  })

  it('trips: add, get, newest first per store and list, decision, remove', async () => {
    const { repos } = await setup()
    const tick = { itemId: 'i1', key: 'milk', name: 'Milk', aisle: 'dairy', qty: 2, unit: 'l', at: 5 }
    const t1 = await repos.trips.add({ listId: 'l1', storeId: 's1', startedAt: 1, finishedAt: 10, walk: true, openAtStart: 3, ticks: [tick] })
    const t2 = await repos.trips.add({ listId: 'l1', storeId: 's1', startedAt: 20, finishedAt: 30, walk: false, openAtStart: 1, ticks: [] })
    await repos.trips.add({ listId: 'l2', storeId: null, startedAt: 1, finishedAt: 2, walk: false, openAtStart: 0, ticks: [] })
    expect(t1).toMatchObject({ walk: true, openAtStart: 3, decision: null, ticks: [tick] })
    expect((await repos.trips.forStore('s1')).map((t) => t.id)).toEqual([t2.id, t1.id])
    expect((await repos.trips.forList('l1', 1)).map((t) => t.id)).toEqual([t2.id])
    expect(await repos.trips.setDecision(t1.id, 'kept')).toBe(true)
    expect((await repos.trips.get(t1.id))?.decision).toBe('kept')
    expect(await repos.trips.remove(t1.id)).toBe(true)
    expect(await repos.trips.get(t1.id)).toBeNull()
  })
})
