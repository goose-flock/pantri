// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { openMemoryDb } from '../testDb'
import { createRepos } from '../repo'

/** Fresh in-memory database with a deterministic clock that moves 1s per call. */
export async function setup(start = 1_700_000_000_000) {
  const db = await openMemoryDb()
  let t = start
  const now = () => (t += 1000)
  const repos = createRepos(db, { now })
  return { db, repos, now, clock: () => t, set: (v: number) => void (t = v) }
}
export type Ctx = Awaited<ReturnType<typeof setup>>
