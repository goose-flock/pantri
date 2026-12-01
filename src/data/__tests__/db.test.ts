// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { migrate } from '../db'
import { openMemoryDb } from '../testDb'
import { ALL_TABLES, MIGRATIONS, SYNC_TABLES } from '../schema'

describe('schema and migrations', () => {
  it('creates every table and stamps user_version', async () => {
    const db = await openMemoryDb()
    const tables = (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).map((t) => t.name)
    expect(tables).toEqual([...ALL_TABLES].sort())
    expect(ALL_TABLES).toHaveLength(13)
    const v = await db.get<{ user_version: number }>('PRAGMA user_version')
    expect(v?.user_version).toBe(MIGRATIONS.at(-1)!.version)
  })
  it('migrating twice is a no-op', async () => {
    const db = await openMemoryDb()
    const before = MIGRATIONS.at(-1)!.version
    expect(await migrate(db)).toBe(before)
  })
  it('every synced table has id, updated_at and deleted', async () => {
    const db = await openMemoryDb()
    for (const t of SYNC_TABLES) {
      const cols = (await db.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name)
      expect(cols, t).toEqual(expect.arrayContaining(['id', 'updated_at', 'deleted']))
    }
  })
  it('migration versions are unique and ascending', () => {
    const vs = MIGRATIONS.map((m) => m.version)
    expect(vs).toEqual([...vs].sort((a, b) => a - b))
    expect(new Set(vs).size).toBe(vs.length)
  })
  it('transactions roll back on error and nest', async () => {
    const db = await openMemoryDb()
    await expect(
      db.transaction(async () => {
        await db.run("INSERT INTO setting (id, value, updated_at, deleted) VALUES ('a','1',1,0)")
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(await db.get("SELECT * FROM setting WHERE id='a'")).toBeNull()
    await db.transaction(async () => {
      await db.transaction(async () => void (await db.run("INSERT INTO setting (id, value, updated_at, deleted) VALUES ('b','1',1,0)")))
    })
    expect(await db.get("SELECT * FROM setting WHERE id='b'")).not.toBeNull()
  })
})
