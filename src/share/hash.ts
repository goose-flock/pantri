// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Row fingerprints for the "known" rule of the share client. Pure. */
import type { Row } from '../data/db'

/** cyrb53: a fast 53-bit string hash. Not a security hash: it only says "this row is not what I last exchanged". */
export function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * cyrb53 over the row's columns as sorted JSON. Null and missing columns are the same thing, so a row from an older sender
 * (no `added_by`) and the same row read back from the database (`added_by` null) have one hash.
 */
export function rowHash(row: Row): string {
  const pairs = Object.keys(row)
    .sort()
    .filter((k) => row[k] !== null && row[k] !== undefined)
    .map((k) => [k, row[k]])
  return cyrb53(JSON.stringify(pairs))
}

export const rowKey = (table: string, row: Row): string => `${table}:${String(row.id)}`
