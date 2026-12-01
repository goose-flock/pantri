// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Repos } from '../../data/repo'
import { staplesCountFor } from './model'

/**
 * How many items the first staples set (Usual when it exists) would add to the list; drives the empty list's
 * `ADD STAPLES · N` pill. 0 means no pill.
 */
export async function staplesCount(repos: Repos, listId: string): Promise<number> {
  return staplesCountFor(repos, listId)
}
