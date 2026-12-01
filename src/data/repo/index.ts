// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, makeCtx } from './base'
import { createItemRepo } from './item'
import { createListRepo } from './list'
import { createLocalRepo } from './local'
import { createOverrideRepo } from './override'
import { createSettingRepo } from './setting'
import { createShareLinkRepo } from './shareLink'
import { createStockRepo } from './stock'
import { createStoreRepo } from './store'
import { createTemplateRepo } from './template'
import { createTripRepo } from './trip'

export function createRepos(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)
  return {
    db,
    now: ctx.now,
    lists: createListRepo(db, opts),
    items: createItemRepo(db, opts),
    stores: createStoreRepo(db, opts),
    templates: createTemplateRepo(db, opts),
    stock: createStockRepo(db, opts),
    overrides: createOverrideRepo(db, opts),
    settings: createSettingRepo(db, opts),
    local: createLocalRepo(db),
    shareLinks: createShareLinkRepo(db),
    trips: createTripRepo(db),
  }
}
export type Repos = ReturnType<typeof createRepos>

export * from './base'
export * from './item'
export * from './list'
export * from './local'
export * from './override'
export * from './setting'
export * from './shareLink'
export * from './stock'
export * from './store'
export * from './template'
export * from './trip'
