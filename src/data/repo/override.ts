// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, makeCtx, upsert } from './base'
import { canonicalKey } from '../../domain/text'

/** The user's corrections to the categoriser ("my shop keeps milk in Pantry"). */
export function createOverrideRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function set(name: string, aisle: string): Promise<void> {
    const key = canonicalKey(name)
    if (key) await upsert(ctx, 'category_override', { id: key, aisle })
  }

  async function clear(name: string): Promise<void> {
    const key = canonicalKey(name)
    await db.run('UPDATE category_override SET deleted=1, updated_at=? WHERE id=? AND deleted=0', [ctx.now(), key])
  }

  /** canonicalKey -> aisle, ready for categorise({ overrides }). */
  async function map(): Promise<Map<string, string>> {
    const rows = await db.all<{ id: string; aisle: string }>('SELECT id, aisle FROM category_override WHERE deleted=0')
    return new Map(rows.map((r) => [r.id, r.aisle]))
  }

  return { set, clear, map }
}
export type OverrideRepo = ReturnType<typeof createOverrideRepo>
