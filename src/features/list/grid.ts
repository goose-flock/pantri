// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Slip's layout as data: aisle headers and rows of cells, two columns filled left to right. Pure. */
import { aisleBlocks, type AisleBlock, type BlockRow, type BlockSource } from './blocks'

export type GridRow =
  | { kind: 'header'; aisle: string; label: string; open: number; done: boolean }
  | { kind: 'cells'; aisle: string; cells: BlockRow[]; /** the last row of its aisle draws no hairline under it */ last: boolean }

/**
 * Aisle by aisle: a header (the open count, or DONE when none is left), then the aisle's cells in `columns` columns,
 * left to right. Ticked and Not here cells stay where they are. An aisle always shows its header, so a DONE aisle is
 * still drawn until Finish clears it.
 */
export function gridRows(source: readonly AisleBlock[] | BlockSource, columns: 1 | 2): GridRow[] {
  const blocks = Array.isArray(source) ? (source as readonly AisleBlock[]) : aisleBlocks(source as BlockSource)
  const out: GridRow[] = []
  for (const b of blocks) {
    out.push({ kind: 'header', aisle: b.aisle, label: b.label, open: b.open, done: b.open === 0 })
    for (let i = 0; i < b.rows.length; i += columns) {
      out.push({ kind: 'cells', aisle: b.aisle, cells: b.rows.slice(i, i + columns), last: i + columns >= b.rows.length })
    }
  }
  return out
}
