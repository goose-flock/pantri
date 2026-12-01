// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { SqlValue } from '../db'
import type { Ctx } from './base'

/** UPDATE the given columns of one live row and stamp updated_at. Returns false when no live row matched. */
export async function patchRow(
  ctx: Ctx,
  table: string,
  id: string,
  fields: Record<string, SqlValue>,
  /** Also stamp content_updated_at (item content edits; ticks leave it alone). */
  o: { content?: boolean } = {},
): Promise<boolean> {
  const cols = Object.keys(fields)
  const t = ctx.now()
  const r = await ctx.db.run(
    `UPDATE ${table} SET ${cols.map((c) => `${c}=?`).join(',')}${cols.length ? ',' : ''}updated_at=?${o.content ? ',content_updated_at=?' : ''} WHERE id=? AND deleted=0`,
    [...cols.map((c) => fields[c]), t, ...(o.content ? [t] : []), id],
  )
  return r.changes > 0
}

export const num = (v: unknown): number | null => (v == null ? null : Number(v))
export const text = (v: unknown): string | null => (v == null ? null : String(v))
