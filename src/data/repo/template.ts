// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, makeCtx, newId, upsert } from './base'
import { num, patchRow, text } from './util'
import type { Template, TemplateItem } from '../types'
import { categorise } from '../../domain/categorise'
import { canonicalKey } from '../../domain/text'
import { parseUnit } from '../../domain/units'

export interface TemplateItemInput {
  name: string
  qty?: number | null
  unit?: string | null
  aisle?: string
  note?: string | null
}

const toTemplate = (r: Record<string, unknown>): Template => ({
  id: r.id as string,
  name: r.name as string,
  icon: text(r.icon),
  updatedAt: Number(r.updated_at),
})
const toTemplateItem = (r: Record<string, unknown>): TemplateItem => ({
  id: r.id as string,
  templateId: r.template_id as string,
  name: r.name as string,
  qty: num(r.qty),
  unit: text(r.unit),
  aisle: r.aisle as string,
  note: text(r.note),
  position: Number(r.position),
})

export function createTemplateRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function get(id: string): Promise<(Template & { items: TemplateItem[] }) | null> {
    const t = await db.get('SELECT * FROM template WHERE id=? AND deleted=0', [id])
    if (!t) return null
    const items = await db.all('SELECT * FROM template_item WHERE template_id=? AND deleted=0 ORDER BY position, id', [id])
    return { ...toTemplate(t), items: items.map(toTemplateItem) }
  }
  async function all(): Promise<Template[]> {
    return (await db.all('SELECT * FROM template WHERE deleted=0 ORDER BY name COLLATE NOCASE, id')).map(toTemplate)
  }

  async function writeItems(templateId: string, items: readonly TemplateItemInput[]): Promise<void> {
    const seen = new Set<string>()
    let pos = 0
    for (const it of items) {
      const name = it.name.trim().replace(/\s+/g, ' ')
      const key = canonicalKey(name)
      if (!name || seen.has(key)) continue // one line per thing in a template
      seen.add(key)
      const u = it.unit ? parseUnit(it.unit) : null
      await upsert(ctx, 'template_item', {
        id: newId('ti_'),
        template_id: templateId,
        name,
        qty: it.qty != null && it.qty > 0 ? it.qty : null,
        unit: typeof u === 'string' ? u : null,
        aisle: it.aisle ?? (categorise(name).aisle as string),
        note: it.note?.trim() || null,
        position: pos++,
      })
    }
  }

  async function create(input: { name: string; icon?: string | null; items?: readonly TemplateItemInput[] }): Promise<NonNullable<Awaited<ReturnType<typeof get>>>> {
    const id = newId('t_')
    await db.transaction(async () => {
      await upsert(ctx, 'template', { id, name: input.name.trim() || 'Template', icon: input.icon ?? null })
      await writeItems(id, input.items ?? [])
    })
    return (await get(id))!
  }

  async function update(id: string, patch: { name?: string; icon?: string | null }): Promise<boolean> {
    const f: Record<string, string | null> = {}
    if (patch.name !== undefined) f.name = patch.name.trim() || 'Template'
    if (patch.icon !== undefined) f.icon = patch.icon
    return patchRow(ctx, 'template', id, f)
  }

  /** Replace all lines of a template. */
  async function setItems(id: string, items: readonly TemplateItemInput[]): Promise<boolean> {
    return db.transaction(async () => {
      if (!(await patchRow(ctx, 'template', id, {}))) return false
      await db.run('UPDATE template_item SET deleted=1, updated_at=? WHERE template_id=? AND deleted=0', [ctx.now(), id])
      await writeItems(id, items)
      return true
    })
  }

  async function remove(id: string): Promise<boolean> {
    return db.transaction(async () => {
      const now = ctx.now()
      const r = await db.run('UPDATE template SET deleted=1, updated_at=? WHERE id=? AND deleted=0', [now, id])
      if (!r.changes) return false
      await db.run('UPDATE template_item SET deleted=1, updated_at=? WHERE template_id=? AND deleted=0', [now, id])
      return true
    })
  }

  return { get, all, create, update, setItems, remove }
}
export type TemplateRepo = ReturnType<typeof createTemplateRepo>
