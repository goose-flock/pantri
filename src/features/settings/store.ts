// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Settings' data work: the phone's name, and "delete everything on this phone". No React. */
import type { Repos } from '../../data/repo'
import { resolveCurrentList } from '../../data/current'
import { LOCAL } from '../../data/keys'
import { ALL_TABLES } from '../../data/schema'
import type { List } from '../../data/types'

export const NAME_MAX = 20
export const DELETE_PHRASE = 'DELETE'

export const confirmMatches = (typed: string): boolean => typed.trim().toUpperCase() === DELETE_PHRASE

/** Saves the name other phones see on this phone's adds and ticks: trimmed, at most 20 characters, absent when empty. */
export async function saveDeviceName(repos: Repos, raw: string): Promise<string> {
  const name = raw.trim().slice(0, NAME_MAX)
  if (name) await repos.local.set(LOCAL.deviceName, name)
  else await repos.local.remove(LOCAL.deviceName)
  return name
}

/**
 * Leaves every share first (best effort: `leave` is the share client's), then empties every table, the local-only ones
 * included (the phone's share id and name, walks, drafts, trips), and makes a fresh "Shopping list". Returns it.
 */
export async function deleteEverything(repos: Repos, leave: (listId: string) => Promise<void>): Promise<List> {
  for (const link of await repos.shareLinks.all()) {
    try {
      await leave(link.listId)
    } catch {
      // The server forgets a phone that is not seen for 30 days; the wipe goes on.
    }
  }
  await repos.db.transaction(async () => {
    for (const t of ALL_TABLES) await repos.db.run(`DELETE FROM ${t}`)
  })
  return resolveCurrentList(repos)
}

/** A file name from a list name: letters and digits, dashes between words. */
export function fileNameFor(listName: string, ext: string): string {
  const base = listName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${base || 'pantri-list'}.${ext}`
}
