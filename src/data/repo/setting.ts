// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, fromJson, makeCtx, toJson, upsert } from './base'

export function createSettingRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)
  async function get<T>(key: string, fallback: T): Promise<T> {
    const r = await db.get<{ value: string }>('SELECT value FROM setting WHERE id=? AND deleted=0', [key])
    return r ? fromJson(r.value, fallback) : fallback
  }
  async function set(key: string, value: unknown): Promise<void> {
    await upsert(ctx, 'setting', { id: key, value: toJson(value) })
  }
  return { get, set }
}
export type SettingRepo = ReturnType<typeof createSettingRepo>
