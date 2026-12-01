// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * CSV and text export of a list, plus trip totals. Pure.
 *
 * CSV is RFC 4180 (CRLF, quotes doubled) with a leading formula guard so a
 * name like "=HYPERLINK(...)" cannot run when the file is opened in a
 * spreadsheet. Text export is the same format the bulk-add parser reads.
 */
import { AISLE_LABELS, DEFAULT_AISLE_ORDER, aislePosition, isAisle } from './categories'
import { formatQty } from './units'

export interface ExportItem {
  name: string
  qty: number | null
  unit: string | null
  aisle: string
  note: string | null
  priceCents: number | null
  checked: boolean
  unavailable: boolean
  sourceTitle?: string | null
  position?: number
}

export interface ExportOptions {
  /** Aisle order (a store's); default is the generic walk order. */
  aisleOrder?: readonly string[]
  /** Display names per aisle (translations, store-custom labels). */
  aisleLabels?: Readonly<Record<string, string>>
  includeChecked?: boolean
}

export const CSV_HEADER = ['aisle', 'name', 'quantity', 'unit', 'checked', 'not_here', 'note', 'price', 'for'] as const

export const labelFor = (aisle: string, labels?: Readonly<Record<string, string>>): string =>
  labels?.[aisle] ?? (isAisle(aisle) ? AISLE_LABELS[aisle] : aisle)

function sortItems<T extends ExportItem>(items: readonly T[], order: readonly string[]): T[] {
  return [...items].sort(
    (a, b) =>
      aislePosition(a.aisle, order) - aislePosition(b.aisle, order) ||
      a.aisle.localeCompare(b.aisle) ||
      (a.position ?? 0) - (b.position ?? 0) ||
      a.name.localeCompare(b.name),
  )
}

/** Quote a CSV cell; neutralise spreadsheet formulas. */
export function csvCell(value: string): string {
  let v = value
  if (/^[=+@\t\r]/.test(v) || (/^-/.test(v) && !/^-\d+([.,]\d+)?$/.test(v))) v = "'" + v
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export const formatPrice = (cents: number): string => (cents / 100).toFixed(2)

export function toCsv(items: readonly ExportItem[], opts: ExportOptions = {}): string {
  const order = opts.aisleOrder ?? DEFAULT_AISLE_ORDER
  const rows = sortItems(items.filter((i) => opts.includeChecked !== false || !i.checked), order).map((i) => [
    labelFor(i.aisle, opts.aisleLabels),
    i.name,
    i.qty == null ? '' : String(i.qty),
    i.unit ?? '',
    i.checked ? 'yes' : 'no',
    i.unavailable ? 'yes' : 'no',
    i.note ?? '',
    i.priceCents == null ? '' : formatPrice(i.priceCents),
    i.sourceTitle ?? '',
  ])
  return [CSV_HEADER as readonly string[], ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

const clean = (s: string): string => s.replace(/[,;]/g, ' ').replace(/[()]/g, (c) => (c === '(' ? '[' : ']')).replace(/\s+/g, ' ').trim()

export interface TextOptions extends ExportOptions {
  /** Prints a title line first. Not read back by parseBulk. */
  title?: string
  /** "- [ ] milk" (default) or plain "- milk". */
  checkboxes?: boolean
}

/** Grouped text list, readable by people and by parseBulk. */
export function toText(items: readonly ExportItem[], opts: TextOptions = {}): string {
  const order = opts.aisleOrder ?? DEFAULT_AISLE_ORDER
  const box = opts.checkboxes !== false
  const sorted = sortItems(items.filter((i) => opts.includeChecked !== false || !i.checked), order)
  const lines: string[] = []
  if (opts.title) lines.push(opts.title, '')
  let current: string | null = null
  for (const i of sorted) {
    if (i.aisle !== current) {
      if (current !== null) lines.push('')
      lines.push(`${labelFor(i.aisle, opts.aisleLabels)}:`)
      current = i.aisle
    }
    const q = i.qty == null ? '' : formatQty({ qty: i.qty, unit: i.unit }, true)
    const marker = box ? (i.checked ? '[x] ' : '[ ] ') : ''
    const note = i.note ? ` (${clean(i.note)})` : ''
    lines.push(`- ${marker}${q ? q + ' ' : ''}${clean(i.name)}${note}`)
  }
  return lines.join('\n') + (lines.length ? '\n' : '')
}

export interface Totals {
  count: number
  checked: number
  unavailable: number
  remaining: number
  /** Sum of prices of lines that have one. */
  priceCents: number
  /** Sum of prices of checked lines (what is in the basket). */
  basketCents: number
  pricedLines: number
  unpricedLines: number
}

export function listTotals(items: readonly Pick<ExportItem, 'checked' | 'unavailable' | 'priceCents'>[]): Totals {
  const t: Totals = { count: items.length, checked: 0, unavailable: 0, remaining: 0, priceCents: 0, basketCents: 0, pricedLines: 0, unpricedLines: 0 }
  for (const i of items) {
    if (i.checked) t.checked++
    else if (i.unavailable) t.unavailable++
    else t.remaining++
    if (i.priceCents == null) t.unpricedLines++
    else {
      t.pricedLines++
      t.priceCents += i.priceCents
      if (i.checked) t.basketCents += i.priceCents
    }
  }
  return t
}
