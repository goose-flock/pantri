// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

// Repository helpers come from @goose/data-core. Local: `upsert` here also stamps the item content clock
// (content_updated_at), which data-core's upsert does not know. applyRemote is not re-exported on purpose: Pantri applies
// remote rows with data/sync.ts applyChanges (the merge rules).
import type { Ctx, SqlValue } from '@goose/data-core'

export {
  type Ctx,
  type RepoOptions,
  makeCtx,
  newId,
  toJson,
  fromJson,
  nn,
  bool,
  softDelete,
  placeholders,
  changedSince,
} from '@goose/data-core'

/** Insert or update one row by id; stamps updated_at and clears deleted unless told otherwise. */
export async function upsert(ctx: Ctx, table: string, row: Record<string, SqlValue>, o: { content?: boolean } = {}): Promise<void> {
  const data: Record<string, SqlValue> = { deleted: 0, ...row, updated_at: ctx.now() }
  if (o.content) data.content_updated_at = data.updated_at
  const cols = Object.keys(data)
  const sql =
    `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== 'id').map((c) => `${c}=excluded.${c}`).join(',')}`
  await ctx.db.run(sql, cols.map((c) => data[c]))
}
