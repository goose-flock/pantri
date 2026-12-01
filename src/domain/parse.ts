// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Free-text parsing for the add bar and bulk add. Pure; never throws.
 *
 *   "2 kg rice, milk x2, eggs"      -> rice 2 kg, milk 2, eggs
 *   "1 1/2 cups flour (plain)"      -> flour 1.5 cup, note "plain"
 *   "Dairy:\n- [x] milk 1 l"        -> aisle hint dairy_eggs, milk 1 l, checked
 *
 * Decimal commas ("1,5 kg") are kept; a comma between digits never splits.
 */
import { aisleFromLabel, type Aisle } from './categories'
import { parseUnit } from './units'
import { compoundSpans } from './compounds'

export interface ParsedItem {
  name: string
  qty: number | null
  unit: string | null
  note: string | null
  /** Set by "[x]" / "✓" markers (text exports round-trip through this parser). */
  checked?: boolean
  /** Set by an aisle header line ("Dairy:") above the item. */
  aisle?: Aisle
  raw: string
}

export interface BulkResult {
  items: ParsedItem[]
  /** Entries that were too long or empty after cleaning. */
  skipped: string[]
}

export const MAX_ENTRY_LENGTH = 200
export const MAX_BULK_ITEMS = 500

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, dozen: 12,
}
const UNI_FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 }
const num = (s: string): number => Number(s.replace(/,(?=\d{3}(?!\d))/g, '').replace(',', '.'))
const round3 = (n: number) => Math.round(n * 1000) / 1000
const okQty = (n: number) => Number.isFinite(n) && n > 0 && n < 1_000_000

/** Take a quantity off the front of s. */
function takeAmount(s: string): { amount: number; rest: string } | null {
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d+)\s*([¼½¾⅓⅔⅛])/))) return { amount: round3(Number(m[1]) + UNI_FRACTIONS[m[2]]), rest: s.slice(m[0].length) }
  if ((m = s.match(/^([¼½¾⅓⅔⅛])/))) return { amount: round3(UNI_FRACTIONS[m[1]]), rest: s.slice(m[0].length) }
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)(?![\d/])/)) && Number(m[3]) > 0)
    return { amount: round3(Number(m[1]) + Number(m[2]) / Number(m[3])), rest: s.slice(m[0].length) }
  if ((m = s.match(/^(\d+)\/(\d+)(?![\d/])/)) && Number(m[2]) > 0)
    return { amount: round3(Number(m[1]) / Number(m[2])), rest: s.slice(m[0].length) }
  // Range: take the upper bound, so the trip never comes up short.
  if ((m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:[-–]|\s+to\s+)\s*(\d+(?:[.,]\d+)?)(?![\d/])/)))
    return { amount: Math.max(num(m[1]), num(m[2])), rest: s.slice(m[0].length) }
  if ((m = s.match(/^\d{1,3}(?:,\d{3})+(?![\d])/))) return { amount: num(m[0]), rest: s.slice(m[0].length) }
  if ((m = s.match(/^\d+(?:[.,]\d+)?/))) return { amount: num(m[0]), rest: s.slice(m[0].length) }
  // Number words. "half" only counts before a unit or "dozen" (so "half and half" stays a name).
  if ((m = s.match(/^half\s+(?:a\s+|an\s+)?(\w+)/i))) {
    const w = m[1].toLowerCase()
    if (w === 'dozen') return { amount: 6, rest: s.slice(m[0].length) }
    if (parseUnit(w)) return { amount: 0.5, rest: s.slice(m[0].length - m[1].length) }
  }
  if ((m = s.match(/^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen)\s+(?=\S)/i))) {
    const rest = s.slice(m[1].length)
    const w = m[1].toLowerCase()
    if (w === 'a' && /^\s+dozen\b/i.test(rest)) return { amount: 12, rest: rest.trimStart().slice(5) }
    return { amount: NUMBER_WORDS[w], rest }
  }
  return null
}

/** "unit + noun" pairs that are one thing: "2 can openers" is not 2 cans of openers. */
const UNIT_COMPOUNDS = /^(?:can|tin|bottle|jar)\s+openers?\b|^tin\s+foil\b|^bottle\s+brush(?:es)?\b|^(?:bag|box)\s+(?:clips?|cutters?|graters?)\b/i

interface Qty {
  qty: number
  unit: string | null
  rest: string
}

/** Quantity plus optional unit off the front: "2 kg rice", "500g pasta", "2 x 500 g pasta", "x2 milk". */
function takeQty(input: string): Qty | null {
  let s = input.trim()
  let m: RegExpMatchArray | null
  if ((m = s.match(/^[x×]\s*(\d+(?:[.,]\d+)?)(?=\s|$)/i)) && okQty(num(m[1]))) return { qty: num(m[1]), unit: null, rest: s.slice(m[0].length).trim() }
  const first = takeAmount(s)
  if (!first || !okQty(first.amount)) return null
  let qty = first.amount
  let unit: string | null = null
  // "7up" is a name, not 7 x "up": glued text must be a unit or an x.
  if (first.rest && !/^\s/.test(first.rest) && !/^[x×]/i.test(first.rest)) {
    const g = first.rest.match(/^[a-zA-Z]+\.?/)
    if (!g || parseUnit(g[0]) === undefined) return null
  }
  s = first.rest.trimStart()
  // "2 x 500 g pasta": multiply.
  if ((m = s.match(/^[x×]\s*/i))) {
    const second = takeAmount(s.slice(m[0].length))
    if (second && okQty(second.amount)) {
      qty = round3(qty * second.amount)
      s = second.rest.trimStart()
    } else if (/^[x×]\s+\S/i.test(s)) {
      s = s.slice(m[0].length) // "2 x milk"
    }
  }
  const w = UNIT_COMPOUNDS.test(s) ? null : s.match(/^([a-zA-Z]+\.?)(?=\s|$|\b)/)
  if (w) {
    const u = parseUnit(w[1])
    if (u !== undefined) {
      const after = s.slice(w[0].length).trim().replace(/^of\s+/i, '')
      if (after) {
        unit = u
        s = after
      }
    }
  }
  return { qty: round3(qty), unit, rest: s.trim() }
}

/** Is the whole string a quantity ("2 kg", "1,5 l", "3")? Returns null otherwise. */
export function parseQuantityText(str: string): { qty: number; unit: string | null } | null {
  return wholeQty(str)
}

function wholeQty(str: string): { qty: number; unit: string | null } | null {
  const t = str.trim()
  if (!t) return null
  const m = t.match(/^(.*?)(?:\s*([a-zA-Z]+\.?))?$/)
  if (!m) return null
  const a = takeAmount(m[1].trim())
  if (a && a.rest.trim() === '' && okQty(a.amount)) {
    if (!m[2]) return { qty: round3(a.amount), unit: null }
    const u = parseUnit(m[2])
    if (u !== undefined) return { qty: round3(a.amount), unit: u }
  }
  // "500g" with no space: takeAmount stops at the letters.
  const g = takeAmount(t)
  if (g && okQty(g.amount)) {
    const u = parseUnit(g.rest.trim())
    if (u !== undefined && g.rest.trim()) return { qty: round3(g.amount), unit: u }
  }
  return null
}

function cleanName(s: string): string {
  return s
    .replace(/^[\s,;.:*•·-]+/, '')
    .replace(/^of\s+/i, '')
    .replace(/[\s,;.:*•·-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Parse one entry (no commas to split on). Returns null when no name is left. */
export function parseLine(raw: string): ParsedItem | null {
  let s = raw.trim()
  if (!s) return null
  let checked: boolean | undefined

  // Bullets, numbering, checkboxes.
  s = s.replace(/^(?:[-*•·–—]|\d+[.)](?=\s+[^\d\s]))\s*/, '')
  const cb = s.match(/^(?:\[([ xX✓✔]?)\]|(☐|☑|✓|✔))\s*/)
  if (cb) {
    checked = cb[1] !== undefined ? /[xX✓✔]/.test(cb[1]) : cb[2] !== '☐'
    s = s.slice(cb[0].length)
  }

  let note: string | null = null
  let qty: number | null = null
  let unit: string | null = null

  // Trailing "(...)": a quantity if it is one and we have none yet, else a note.
  const paren = s.match(/^(.*?)\s*\(([^()]*)\)\s*$/)
  let parenQty: { qty: number; unit: string | null } | null = null
  if (paren) {
    s = paren[1]
    const inner = paren[2].trim()
    parenQty = wholeQty(inner)
    if (!parenQty && inner) note = inner
  }

  const lead = takeQty(s)
  if (lead && lead.rest) {
    qty = lead.qty
    unit = lead.unit
    s = lead.rest
  } else {
    // Trailing forms: "milk x2", "milk: 2 l", "milk - 2", "rice 2 kg".
    let m: RegExpMatchArray | null
    if ((m = s.match(/^(.*\S)\s*[x×]\s*(\d+(?:[.,]\d+)?)$/i)) && okQty(num(m[2]))) {
      qty = num(m[2])
      s = m[1]
    } else if ((m = s.match(/^(.*?\S)(?:\s+[-–—]\s+|\s*:\s*)(.+)$/))) {
      const w = wholeQty(m[2])
      if (w) {
        qty = w.qty
        unit = w.unit
        s = m[1]
      } else if (!note) {
        note = m[2].trim() || null
        s = m[1]
      }
    } else if ((m = s.match(/^(.*\S)\s+(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+\.?)$/))) {
      const u = parseUnit(m[3])
      if (typeof u === 'string' && okQty(num(m[2]))) {
        qty = num(m[2])
        unit = u
        s = m[1]
      }
    }
  }
  if (qty == null && !parenQty && !note) {
    // "eggs 12", "milk 2": a trailing whole number is a count.
    const m = s.match(/^(.*[^\d\s].*?)\s+(\d{1,2})$/)
    if (m && /\p{L}/u.test(m[1]) && okQty(Number(m[2]))) {
      qty = Number(m[2])
      s = m[1]
    }
  }
  if (qty == null && parenQty) {
    qty = parenQty.qty
    unit = parenQty.unit
  }

  const name = cleanName(s)
  if (!name || !/\p{L}/u.test(name)) return null
  // "1 l", "1.5kg": a quantity with no thing. Never an item called "l".
  if (typeof parseUnit(name) === 'string') return null
  const out: ParsedItem = { name, qty, unit, note, raw: raw.trim() }
  if (checked !== undefined) out.checked = checked
  return out
}

/** Split a line on commas and semicolons, but not inside (...) and not in decimal commas. */
export function splitEntries(line: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    const afterX = /(?:^|\s)[x×]\d+$/i.test(cur) // "milk x2,3 eggs": the comma ends the count
    const decimalComma = c === ',' && /\d/.test(line[i - 1] ?? '') && /\d/.test(line[i + 1] ?? '') && !afterX
    if ((c === ',' || c === ';') && depth === 0 && !decimalComma) {
      out.push(cur)
      cur = ''
    } else cur += c
  }
  out.push(cur)
  return out.map((s) => s.trim()).filter(Boolean)
}

/**
 * Dictation split: "milk and eggs & bread" -> three entries. Whole words only, outside parentheses.
 * A known compound ("mac and cheese") stays whole, and a split that would leave an empty part is not made.
 */
export function splitAnd(raw: string): string[] {
  // "milk and" / "and milk": a dangling connective is not part of the name.
  const trimmed = raw.replace(/^(?:and|&)\s+/i, '').replace(/\s+(?:and|&)\s*$/i, '')
  const entry = trimmed.trim() ? trimmed : raw
  const spans = compoundSpans(entry)
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < entry.length; i++) {
    const c = entry[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    if (depth === 0) {
      const rest = entry.slice(i)
      const m = rest.match(/^\s+(?:and|&)\s+/i)
      if (m && cur.trim() && !spans.some(([a, b]) => i > a && i < b)) {
        parts.push(cur)
        cur = ''
        i += m[0].length - 1
        continue
      }
    }
    cur += c
  }
  parts.push(cur)
  const kept = parts.map((p) => p.trim())
  return kept.some((p) => !p) ? [entry] : kept
}

/**
 * Parse pasted text: one item per line, several per line when comma separated (or joined by " and " / " & ").
 * A line that is just an aisle name ("Dairy:") sets the aisle hint for the
 * lines below it until a blank line or another header.
 */
export function parseBulk(text: string): BulkResult {
  const items: ParsedItem[] = []
  const skipped: string[] = []
  let hint: Aisle | undefined
  for (const lineRaw of text.split(/\r?\n/)) {
    let line = lineRaw.trim()
    if (!line) {
      hint = undefined
      continue
    }
    let lineHint = hint
    const header = line.match(/^(?:[-*•·]\s*)?([^:,]{2,30}):\s*(.*)$/)
    if (header) {
      const a = aisleFromLabel(header[1])
      if (a) {
        if (!header[2].trim()) {
          hint = a
          continue
        }
        lineHint = a
        line = header[2]
      }
    }
    let prev: ParsedItem | null = null
    for (const entry of splitEntries(line).flatMap(splitAnd)) {
      if (items.length >= MAX_BULK_ITEMS || entry.length > MAX_ENTRY_LENGTH) {
        skipped.push(entry)
        continue
      }
      const p = parseLine(entry)
      if (!p) {
        // "tomatoes, 400 g": an entry that is only an amount belongs to the entry before it.
        const q = wholeQty(entry)
        if (q && prev && prev.qty == null) {
          prev.qty = q.qty
          prev.unit = q.unit
          prev.raw = `${prev.raw}, ${entry.trim()}`
        } else skipped.push(entry)
        continue
      }
      if (lineHint) p.aisle = lineHint
      items.push(p)
      prev = p
    }
  }
  return { items, skipped }
}
