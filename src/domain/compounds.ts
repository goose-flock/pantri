// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Names that contain " and " or " & " and are one thing. `parseBulk` splits dictation ("milk and eggs") on those words
 * but leaves a whole entry alone when its normalised form is listed here. Adding an entry is data, not
 * code. Entries are normalised (lower case, no punctuation, "&" read as "and").
 */
export const COMPOUNDS: ReadonlySet<string> = new Set([
  'half and half',
  'mac and cheese',
  'macaroni and cheese',
  'fish and chips',
  'salt and vinegar crisps',
  'salt and vinegar chips',
  'cheese and onion crisps',
  'sweet and sour sauce',
  'cookies and cream',
  'pork and beans',
  'bread and butter pickles',
  'ben and jerrys',
  'head and shoulders',
  'oil and vinegar dressing',
])

/** Normal form used for the lookup: lower case, "&" as "and", letters and digits only, single spaces. */
export function compoundKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const escapeChar = (ch: string): string => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** "ben and jerrys" -> a regex that also takes "Ben & Jerry's": "and" is "and" or "&", apostrophes are optional. */
function patternFor(compound: string): RegExp {
  const parts = compound.split(' ').map((w) => (w === 'and' ? '(?:and|&)' : [...w].map(escapeChar).join("['\u2019]?")))
  return new RegExp(`(?<![\\p{L}\\p{N}])${parts.join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu')
}

const PATTERNS: RegExp[] = [...COMPOUNDS].map(patternFor)

/** [start, end) ranges of the entry that are a known compound ("Half & Half", "ben & jerry's"), amounts around them left out. */
export function compoundSpans(entry: string): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (const re of PATTERNS) {
    re.lastIndex = 0
    for (let m = re.exec(entry); m; m = re.exec(entry)) out.push([m.index, m.index + m[0].length])
  }
  return out
}

/** Does the entry contain a known compound? */
export function isCompound(entry: string): boolean {
  return compoundSpans(entry).length > 0
}
