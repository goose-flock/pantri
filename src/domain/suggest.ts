// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Suggestions while typing: names from earlier shops that start like the word being typed. Pure.
 */
import type { Trip } from '../data/types'
import { canonicalKey, normalizeName } from './text'

export const SUGGEST_MIN_CHARS = 2
export const SUGGEST_MAX = 4

/** The entry being typed: the text after the last separator, trimmed at the start. */
export function currentEntry(text: string): { head: string; word: string } {
  const i = Math.max(text.lastIndexOf('\n'), text.lastIndexOf(','), text.lastIndexOf(';'))
  const head = text.slice(0, i + 1)
  return { head, word: text.slice(i + 1).replace(/^\s+/, '') }
}

/**
 * Names ticked in earlier shops (newest first, each name once) whose words start with what is typed, skipping the ones
 * already open on the list and an exact match of what is typed.
 */
export function suggestNames(
  typed: string,
  trips: readonly Pick<Trip, 'finishedAt' | 'ticks'>[],
  openKeys: Iterable<string> = [],
): string[] {
  const q = normalizeName(typed)
  if (q.length < SUGGEST_MIN_CHARS) return []
  const open = new Set(openKeys)
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of [...trips].sort((a, b) => b.finishedAt - a.finishedAt)) {
    for (const tick of t.ticks) {
      if (seen.has(tick.key)) continue
      seen.add(tick.key)
      if (open.has(tick.key) || tick.key === canonicalKey(typed)) continue
      const n = normalizeName(tick.name)
      if (n.startsWith(q) || n.split(' ').some((w) => w.startsWith(q))) out.push(tick.name)
    }
  }
  return out.slice(0, SUGGEST_MAX)
}
