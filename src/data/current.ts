// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Repos } from './repo'
import type { List } from './types'
import { LOCAL } from './keys'

export const DEFAULT_LIST_NAME = 'Shopping list'

/**
 * The list the phone shows: the one in local kv `ui.currentList` when it still exists, else the first list, else a new
 * "Shopping list" (there is always one list). Stores the result so the next call is cheap.
 */
export async function resolveCurrentList(repos: Repos): Promise<List> {
  const id = await repos.local.get<string | null>(LOCAL.currentList, null)
  let list = id ? await repos.lists.get(id) : null
  if (!list) list = (await repos.lists.all())[0] ?? (await repos.lists.create({ name: DEFAULT_LIST_NAME }))
  if (list.id !== id) await repos.local.set(LOCAL.currentList, list.id)
  return list
}
