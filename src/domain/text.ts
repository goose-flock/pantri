// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Text normalisation shared by items, stock and the categoriser. Pure. */

/**
 * Lowercase, strip accents from Latin letters (piña -> pina), keep letters and
 * digits of every script (хлеб, ψωμί, 牛乳 stay distinct), and collapse everything
 * else to single spaces. Combining marks of other scripts are kept (й, Arabic
 * and Devanagari vowel signs carry meaning). A name with no letters or digits at
 * all (an emoji) gives '' and must never be used as a merge key.
 */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/([a-z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()
}

const IRREGULAR: Record<string, string> = { leaves: 'leaf', loaves: 'loaf', knives: 'knife', halves: 'half', geese: 'goose' }

/**
 * Cheap English stemmer: only folds plurals so "tomatoes", "tomato" and
 * "Tomatoes " compare equal. It is applied to both the keyword table and the
 * input, so it only has to be consistent, not linguistically correct.
 */
export function stem(token: string): string {
  const irr = IRREGULAR[token]
  if (irr) return irr
  const n = token.length
  if (n <= 3) return token
  if (token.endsWith('ies') && n > 4) return token.slice(0, -3) + 'y'
  if (token.endsWith('ie') && n > 4) return token.slice(0, -2) + 'y'
  if (token.endsWith('oes')) return token.slice(0, -2)
  if (/(ches|shes|xes|sses)$/.test(token)) return token.slice(0, -2)
  if (/(ss|us|is)$/.test(token)) return token
  if (token.endsWith('s')) return token.slice(0, -1)
  return token
}

export function tokens(name: string): string[] {
  const n = normalizeName(name)
  return n ? n.split(' ').map(stem) : []
}

/** Stable identity of an item name: "Cherry Tomatoes" and "cherry tomato" share a key. */
export function canonicalKey(name: string): string {
  return tokens(name).join(' ')
}
