// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The share client: create, join, sync, rotate and leave, against a `ShareApi`. No React, no globals: the
 * screens' wrappers live in ./index, and tests run this against a fake server.
 *
 * The relay stores the last row it got per id and never merges. This phone sends every row whose fingerprint differs from
 * the one it last exchanged (`ShareLink.known`), applies what comes back with `applyChanges` (the law-tested merge) and goes
 * again when the merge kept something the incoming row lacked, so the server copy converges and the loop ends.
 */
import type { Row } from '../data/db'
import type { Repos } from '../data/repo'
import { newId } from '../data/repo/base'
import { LOCAL } from '../data/keys'
import { applyChanges, collectListRows, filterToList, type ApplyReport, type Changes } from '../data/sync'
import type { ShareLink } from '../data/types'
import { ShareError, type ShareApi } from './api'
import { rowHash, rowKey } from './hash'
import type { JoinResult, ShareResult, ShareStatus } from './types'

/** Live items a shared list may hold (the server enforces the same limit). */
export const MAX_SHARED_ITEMS = 300
/** Rounds in one sync: the first pulls, the others only push what the merge kept. */
export const MAX_ROUNDS = 3

/** The characters codes are made of; nothing else can be in one. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'

/** Uppercases and drops what cannot be in a code (0, O, 1, I, L, U and anything that is not a letter or digit). */
export function normalizeCode(input: string): string {
  return [...input.toUpperCase()].filter((c) => CODE_ALPHABET.includes(c)).join('').slice(0, 6)
}

export async function deviceId(repos: Repos): Promise<string> {
  let id = await repos.local.get<string | null>(LOCAL.deviceId, null)
  if (!id) {
    id = newId('d_')
    await repos.local.set(LOCAL.deviceId, id)
  }
  return id
}

/** The name other phones see on this phone's adds and ticks: `device.name`, at most 20 characters, or null. */
export async function deviceName(repos: Repos): Promise<string | null> {
  const n = await repos.local.get<string | null>(LOCAL.deviceName, null)
  return n && n.trim() ? n.trim().slice(0, 20) : null
}

// ── What leaves and enters ──────────────────────────────────────────────────

/**
 * Per-phone fields of the list row never travel: which store this phone shops at, its own share id and where the list sits
 * in its own Lists. Everyone keeps their own.
 */
export function sanitizeOutgoing(changes: Changes): Changes {
  return {
    list: (changes.list ?? []).map((r) => ({ ...r, store_id: null, share_id: null, position: 0 })),
    item: changes.item ?? [],
  }
}

/** An incoming list row keeps this phone's store, share id and position. */
function keepLocalFields(incoming: Changes, local: Row | undefined, shareId: string): Changes {
  return {
    list: (incoming.list ?? []).map((r) => ({
      ...r,
      store_id: local ? local.store_id ?? null : null,
      share_id: shareId,
      position: local ? local.position ?? 0 : 0,
    })),
    item: incoming.item ?? [],
  }
}

const liveItems = (c: Changes): number => (c.item ?? []).filter((r) => !r.deleted).length
const count = (c: Changes): number => (c.list?.length ?? 0) + (c.item?.length ?? 0)

/**
 * The fingerprint of a row for the `known` rule. A list row is hashed without `updated_at`: this phone bumps it when only its
 * own store or position changed, and that must neither be pushed nor let a stale name win.
 */
const hashOf = (table: 'list' | 'item', row: Row): string => (table === 'list' ? rowHash({ ...row, updated_at: null }) : rowHash(row))

function flat(c: Changes): Array<{ key: string; hash: string }> {
  return [
    ...(c.list ?? []).map((row) => ({ key: rowKey('list', row), hash: hashOf('list', row) })),
    ...(c.item ?? []).map((row) => ({ key: rowKey('item', row), hash: hashOf('item', row) })),
  ]
}

function unsent(c: Changes, known: Record<string, string>): Changes {
  const keep = (table: 'list' | 'item', rows: Row[] | undefined) => (rows ?? []).filter((r) => hashOf(table, r) !== known[rowKey(table, r)])
  return { list: keep('list', c.list), item: keep('item', c.item) }
}

/**
 * When nothing of the list row's shared content changed on this phone since the last exchange, its `updated_at` may only
 * have moved because the phone's own store or position changed. That must not beat another phone's rename: step back
 * behind the incoming row so it wins the merge.
 */
async function yieldListTo(repos: Repos, listId: string, incoming: Changes, known: Record<string, string>): Promise<void> {
  const theirs = incoming.list?.[0]
  const mine = await repos.db.get('SELECT * FROM list WHERE id=?', [listId])
  if (!theirs || !mine) return
  const ours = sanitizeOutgoing({ list: [mine] }).list![0]
  if (hashOf('list', ours) === known[rowKey('list', theirs)] && Number(mine.updated_at) >= Number(theirs.updated_at)) {
    await repos.db.run('UPDATE list SET updated_at=? WHERE id=?', [Number(theirs.updated_at) - 1, listId])
  }
}

// ── Create, join, leave, rotate ─────────────────────────────────────────────

export async function createShareWith(repos: Repos, api: ShareApi, listId: string): Promise<ShareResult> {
  const list = await repos.lists.get(listId)
  if (!list) throw new Error('That list is gone.')
  const local = sanitizeOutgoing(await collectListRows(repos.db, listId))
  const rows = { list: local.list ?? [], item: (local.item ?? []).filter((r) => !r.deleted) }
  if (rows.item.length > MAX_SHARED_ITEMS) throw new ShareError('http', 413, 'LIST_FULL')
  const res = await api.create({ deviceId: await deviceId(repos), rows })
  const known: Record<string, string> = {}
  for (const { key, hash } of flat(rows)) known[key] = hash
  await repos.shareLinks.put({ listId, shareId: res.shareId, code: res.code, token: res.token, rev: res.rev, known, peers: 1, lastSyncAt: repos.now(), state: 'ok' })
  await repos.lists.update(listId, { shareId: res.shareId })
  return { shareId: res.shareId, code: res.code, rev: res.rev }
}

export async function joinShareWith(repos: Repos, api: ShareApi, rawCode: string): Promise<JoinResult> {
  const code = normalizeCode(rawCode)
  if (code.length !== 6) throw new ShareError('http', 404, 'NOT_FOUND')
  const res = await api.join({ code, deviceId: await deviceId(repos) })
  const mine = await repos.db.get('SELECT * FROM list WHERE id=?', [res.listId])
  const incoming = filterToList(res.rows ?? {}, res.listId)
  await applyChanges(repos.db, keepLocalFields(incoming, mine ?? undefined, res.shareId), { now: repos.now })
  // A list that arrives gets the Shopping-list order after the lists that are already here.
  if (!mine) {
    const others = await repos.lists.all()
    await repos.db.run('UPDATE list SET position=? WHERE id=?', [others.length, res.listId])
  }
  const known: Record<string, string> = {}
  for (const { key, hash } of flat(incoming)) known[key] = hash
  await repos.shareLinks.put({ listId: res.listId, shareId: res.shareId, code, token: res.token, rev: res.rev, known, peers: res.devices, lastSyncAt: repos.now(), state: 'ok' })
  await repos.lists.update(res.listId, { shareId: res.shareId })
  return { listId: res.listId, code }
}

/** Best effort on the server when offline; always deletes the local link and sets `shareId: null`. The list stays. */
export async function leaveShareWith(repos: Repos, api: ShareApi, listId: string): Promise<void> {
  const link = await repos.shareLinks.get(listId)
  if (link && link.state === 'ok') {
    try {
      await api.leave(link.shareId, link.token)
    } catch {
      // Offline or already gone: the server evicts a phone that is not seen for 30 days.
    }
  }
  await repos.shareLinks.remove(listId)
  await repos.lists.update(listId, { shareId: null })
}

export async function rotateCodeWith(repos: Repos, api: ShareApi, listId: string): Promise<string> {
  const link = await repos.shareLinks.get(listId)
  if (!link || link.state !== 'ok') throw new ShareError('http', 404, 'NOT_FOUND')
  const { code } = await api.newCode(link.shareId, link.token)
  await repos.shareLinks.patch(listId, { code })
  return code
}

// ── Sync ────────────────────────────────────────────────────────────────────

export interface SyncOutcome {
  status: ShareStatus
  peers: number
  rev: number
  lastSyncAt: number | null
  overwrittenItems: string[]
  /** rows that came in (applied) across all rounds */
  pulled: number
  /** requests made */
  rounds: number
  error?: ShareError
}

const outcome = (status: ShareStatus, link: ShareLink | null, extra: Partial<SyncOutcome> = {}): SyncOutcome => ({
  status,
  peers: link?.peers ?? 0,
  rev: link?.rev ?? 0,
  lastSyncAt: link?.lastSyncAt ?? null,
  overwrittenItems: [],
  pulled: 0,
  rounds: 0,
  ...extra,
})

/** Sync one shared list once. Network and server failures come back as a status, never as a throw. */
export async function syncOnce(repos: Repos, api: ShareApi, listId: string): Promise<SyncOutcome> {
  let link = await repos.shareLinks.get(listId)
  if (!link) return outcome('local', null)
  if (link.state === 'gone' || link.state === 'unauthorized') return outcome(link.state, link)
  if (!(await repos.lists.get(listId))) return outcome('local', link)

  const overwritten = new Set<string>()
  let pulled = 0
  let rounds = 0
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const local = sanitizeOutgoing(await collectListRows(repos.db, listId))
    if (liveItems(local) > MAX_SHARED_ITEMS) return outcome('full', link, { overwrittenItems: [...overwritten], pulled, rounds })
    const out = unsent(local, link.known)
    // Round 0 always asks the server (that is the pull); later rounds only push what the merge kept.
    if (round > 0 && count(out) === 0) break
    let res
    try {
      res = await api.sync(link.shareId, link.token, { since: link.rev, rows: out })
    } catch (e) {
      if (!(e instanceof ShareError)) throw e
      rounds++
      return failure(repos, listId, link, e, { overwrittenItems: [...overwritten], pulled, rounds })
    }
    rounds++
    const known = { ...link.known }
    for (const { key, hash } of flat(out)) known[key] = hash
    const incoming = filterToList(res.rows ?? {}, listId)
    // `link.known` is what was exchanged before this round: it decides whether the list row has anything of this phone's own.
    await yieldListTo(repos, listId, incoming, link.known)
    const mine = await repos.db.get('SELECT * FROM list WHERE id=?', [listId])
    const report: ApplyReport = await applyChanges(repos.db, keepLocalFields(incoming, mine ?? undefined, link.shareId), { now: repos.now })
    for (const { key, hash } of flat(incoming)) known[key] = hash
    for (const id of report.overwrittenItems) overwritten.add(id)
    pulled += (report.applied.item ?? 0) + (report.applied.list ?? 0)
    await repos.shareLinks.patch(listId, { rev: res.rev, known, peers: res.devices, lastSyncAt: repos.now() })
    link = (await repos.shareLinks.get(listId))!
  }
  return outcome('synced', link, { overwrittenItems: [...overwritten], pulled, rounds })
}

async function failure(repos: Repos, listId: string, link: ShareLink, e: ShareError, extra: Partial<SyncOutcome>): Promise<SyncOutcome> {
  if (e.kind === 'offline') return outcome('offline', link, { ...extra, error: e })
  if (e.status === 401 || e.status === 410 || e.status === 404) {
    // 401: away too long (evicted). 410/404: the share is gone. The list stays here as a local list.
    const state = e.status === 401 ? 'unauthorized' : 'gone'
    await repos.shareLinks.patch(listId, { state })
    await repos.lists.update(listId, { shareId: null })
    return outcome(state, { ...link, state }, { ...extra, error: e })
  }
  if (e.status === 413) return outcome('full', link, { ...extra, error: e })
  return outcome('error', link, { ...extra, error: e })
}
