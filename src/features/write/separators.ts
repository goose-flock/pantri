// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Where the parser will split the typed text, so the writing view can draw those separators in the accent
 * commas and semicolons outside brackets, and the words "and" and "&" between two entries. Pure and
 * cosmetic: the preview is what really decides. `isCompound` lets "mac and cheese" keep its "and" (the COMPOUNDS set);
 * without it every " and " counts.
 */
export interface TextSegment {
  text: string
  /** true for a separator: draw it in the accent */
  sep: boolean
}

const WORD = /^(and|&)(?=\s)/i

export function separatorSegments(text: string, isCompound?: (entry: string) => boolean): TextSegment[] {
  const marks: Array<[number, number]> = []
  let offset = 0
  for (const line of text.split('\n')) {
    let depth = 0
    let entryStart = 0
    let words: Array<[number, number]> = []
    const flush = (end: number) => {
      const entry = line.slice(entryStart, end)
      const lead = entry.length - entry.trimStart().length
      const trail = entry.trimEnd().length
      const compound = isCompound?.(entry.trim().toLowerCase().replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ')) ?? false
      if (!compound) {
        for (const [a, b] of words) {
          // a word at the edge of an entry would leave an empty entry: not a separator
          if (a - entryStart > lead && b - entryStart < trail) marks.push([offset + a, offset + b])
        }
      }
      words = []
    }
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (c === '(') depth++
      else if (c === ')') depth = Math.max(0, depth - 1)
      if (depth > 0) continue
      const decimalComma = c === ',' && /\d/.test(line[i - 1] ?? '') && /\d/.test(line[i + 1] ?? '')
      if ((c === ',' || c === ';') && !decimalComma) {
        flush(i)
        marks.push([offset + i, offset + i + 1])
        entryStart = i + 1
      } else if (/\s/.test(c)) {
        const m = WORD.exec(line.slice(i + 1))
        if (m) words.push([i + 1, i + 1 + m[0].length])
      }
    }
    flush(line.length)
    offset += line.length + 1
  }
  marks.sort((a, b) => a[0] - b[0])
  const out: TextSegment[] = []
  let at = 0
  for (const [a, b] of marks) {
    if (a > at) out.push({ text: text.slice(at, a), sep: false })
    out.push({ text: text.slice(a, b), sep: true })
    at = b
  }
  if (at < text.length) out.push({ text: text.slice(at), sep: false })
  return out
}
