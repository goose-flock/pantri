// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Offline auto-categoriser: item name -> aisle key. Pure and synchronous, so
 * it works at the shelf with no signal. A user correction is stored as a
 * category_override and wins over everything here.
 */
import { AISLES, type Aisle } from './categories'
import { KEYWORD_LOCALES, entriesOf, type Locale } from './keywords'
import { canonicalKey, tokens } from './text'

export interface Categorisation {
  aisle: Aisle | string
  source: 'override' | 'keyword' | 'modifier' | 'default'
  /** The keyword phrase that decided it. */
  matched?: string
}

export interface CategoriseOptions {
  /** canonicalKey(name) -> aisle, from the user's corrections. */
  overrides?: ReadonlyMap<string, string>
  /** Locales to match against; default all. */
  locales?: readonly Locale[]
}

interface Entry {
  tokens: string[]
  aisle: Aisle
  phrase: string
}

let INDEX: Map<string, Entry[]> | null = null
let INDEX_KEY = ''

function indexFor(locales: readonly Locale[]): Map<string, Entry[]> {
  const key = [...locales].sort().join(',')
  if (INDEX && INDEX_KEY === key) return INDEX
  const idx = new Map<string, Entry[]>()
  for (const loc of locales) {
    const table = KEYWORD_LOCALES[loc]
    for (const aisle of AISLES) {
      if (aisle === 'other') continue
      for (const phrase of entriesOf(table[aisle])) {
        const toks = tokens(phrase)
        if (!toks.length) continue
        const list = idx.get(toks[0]) ?? []
        list.push({ tokens: toks, aisle, phrase })
        idx.set(toks[0], list)
      }
    }
  }
  INDEX = idx
  INDEX_KEY = key
  return idx
}

/** Every keyword phrase with its aisle, for tests and docs. */
export function allKeywords(locales: readonly Locale[] = ['en', 'es']): Array<{ phrase: string; aisle: Aisle; locale: Locale }> {
  const out: Array<{ phrase: string; aisle: Aisle; locale: Locale }> = []
  for (const locale of locales)
    for (const aisle of AISLES) {
      if (aisle === 'other') continue
      for (const phrase of entriesOf(KEYWORD_LOCALES[locale][aisle])) out.push({ phrase, aisle, locale })
    }
  return out
}

const CAN_WORDS = new Set(['canned', 'tinned'])

export function categorise(name: string, opts: CategoriseOptions = {}): Categorisation {
  const key = canonicalKey(name)
  if (!key) return { aisle: 'other', source: 'default' }

  const override = opts.overrides?.get(key)
  if (override) return { aisle: override, source: 'override' }

  const toks = key.split(' ')
  const idx = indexFor(opts.locales ?? ['en', 'es'])

  let best: { entry: Entry; score: number } | null = null
  for (let i = 0; i < toks.length; i++) {
    const cands = idx.get(toks[i])
    if (!cands) continue
    for (const c of cands) {
      let ok = i + c.tokens.length <= toks.length
      for (let k = 1; ok && k < c.tokens.length; k++) if (toks[i + k] !== c.tokens[k]) ok = false
      if (!ok) continue
      // Longer phrase wins; on equal length the later one (the head noun).
      const score = c.tokens.length * 1000 + (i + c.tokens.length)
      if (!best || score > best.score) best = { entry: c, score }
    }
  }

  const has = (w: string) => toks.includes(w)
  if (has('frozen') && (!best || best.entry.aisle !== 'frozen')) {
    return { aisle: 'frozen', source: 'modifier', matched: 'frozen' }
  }
  if (best) {
    const a = best.entry.aisle
    if (toks.some((t) => CAN_WORDS.has(t)) && (a === 'produce' || a === 'meat_seafood' || a === 'dairy_eggs')) {
      return { aisle: 'pantry', source: 'modifier', matched: 'canned' }
    }
    if (has('dried') && a === 'produce') return { aisle: 'pantry', source: 'modifier', matched: 'dried' }
    return { aisle: a, source: 'keyword', matched: best.entry.phrase }
  }
  if (toks.some((t) => CAN_WORDS.has(t)) || has('dried')) {
    return { aisle: 'pantry', source: 'modifier', matched: toks.find((t) => CAN_WORDS.has(t) || t === 'dried') }
  }
  return { aisle: 'other', source: 'default' }
}

/** Shorthand: just the aisle. */
export function classify(name: string, opts?: CategoriseOptions): Aisle | string {
  return categorise(name, opts).aisle
}
