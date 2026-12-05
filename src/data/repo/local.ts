// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Local-only key/value state (table local_kv, never synced): the current list, hints, the device id and name, walk
 * sessions, drafts and preferences. Keys are namespaced: ui.*, hint.*, device.*, walk.*, draft.*, pref.*, flock.* (settings the Flock's apps share by name).
 */
import type { Db } from '../db'
import { fromJson, toJson } from './base'

export const LOCAL_NAMESPACES = ['ui', 'hint', 'device', 'walk', 'draft', 'pref', 'flock'] as const
const KEY = /^(ui|hint|device|walk|draft|pref|flock)\.[A-Za-z0-9_.:-]+$/

function check(key: string): void {
  if (!KEY.test(key)) throw new Error(`local key must be ${LOCAL_NAMESPACES.join('|')}.<name>: ${key}`)
}

export function createLocalRepo(db: Db) {
  return {
    async get<T>(key: string, fallback: T): Promise<T> {
      check(key)
      const r = await db.get<{ value: string }>('SELECT value FROM local_kv WHERE id=?', [key])
      return r ? fromJson<T>(r.value, fallback) : fallback
    },
    async set(key: string, value: unknown): Promise<void> {
      check(key)
      await db.run('INSERT INTO local_kv (id, value) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value', [key, toJson(value)])
    },
    async remove(key: string): Promise<void> {
      check(key)
      await db.run('DELETE FROM local_kv WHERE id=?', [key])
    },
  }
}
export type LocalRepo = ReturnType<typeof createLocalRepo>
