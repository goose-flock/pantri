// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Sync state of shared lists (table share_link, local only).
 */
import type { Db } from '../db'
import { fromJson, toJson } from './base'
import { num, text } from './util'
import type { ShareLink } from '../types'

const toLink = (r: Record<string, unknown>): ShareLink => ({
  listId: r.list_id as string,
  shareId: r.share_id as string,
  code: r.code as string,
  token: r.token as string,
  rev: Number(r.rev),
  known: fromJson<Record<string, string>>(r.known, {}),
  peers: Number(r.peers),
  lastSyncAt: num(r.last_sync_at),
  state: (text(r.state) ?? 'ok') as ShareLink['state'],
})

export function createShareLinkRepo(db: Db) {
  async function get(listId: string): Promise<ShareLink | null> {
    const r = await db.get('SELECT * FROM share_link WHERE list_id=?', [listId])
    return r ? toLink(r) : null
  }
  async function all(): Promise<ShareLink[]> {
    return (await db.all('SELECT * FROM share_link ORDER BY list_id')).map(toLink)
  }
  /** Insert or replace the whole link. */
  async function put(l: ShareLink): Promise<void> {
    await db.run(
      `INSERT INTO share_link (list_id, share_id, code, token, rev, known, peers, last_sync_at, state) VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT(list_id) DO UPDATE SET share_id=excluded.share_id, code=excluded.code, token=excluded.token, rev=excluded.rev,
         known=excluded.known, peers=excluded.peers, last_sync_at=excluded.last_sync_at, state=excluded.state`,
      [l.listId, l.shareId, l.code, l.token, l.rev, toJson(l.known), l.peers, l.lastSyncAt, l.state],
    )
  }
  /** Change some fields of an existing link; false when there is none. */
  async function patch(listId: string, p: Partial<Omit<ShareLink, 'listId'>>): Promise<boolean> {
    const cur = await get(listId)
    if (!cur) return false
    await put({ ...cur, ...p, listId })
    return true
  }
  async function remove(listId: string): Promise<void> {
    await db.run('DELETE FROM share_link WHERE list_id=?', [listId])
  }
  return { get, all, put, patch, remove }
}
export type ShareLinkRepo = ReturnType<typeof createShareLinkRepo>
