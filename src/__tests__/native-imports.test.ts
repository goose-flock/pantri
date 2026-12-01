// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The native-import guard: every app is web-capable by construction, so a native-only package is
 * imported in exactly one seam module, and nothing imports expo-notifications (Pantri asks for no permission).
 */
const SRC = join(__dirname, '..')

/** package (or path fragment) -> the only files under src/ that may import it. */
const SEAMS: Record<string, string[]> = {
  'expo-sqlite': [], // data-core's adapter owns it; nothing in src imports it
  'expo-keep-awake': ['lib/keepAwake.ts'],
  'expo-file-system': ['lib/shareOut.ts'],
  'expo-sharing': ['lib/shareOut.ts'],
  'pantri-share-in': ['features/incoming/useIncomingText.ts'],
}
const NEVER = ['expo-notifications']

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
  })
}

/** Module specifiers of import/export-from/require/dynamic import statements. */
function specifiers(src: string): string[] {
  const out: string[] = []
  const re = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g
  for (let m = re.exec(src); m; m = re.exec(src)) out.push(m[2])
  return out
}

const files = walk(SRC)
  .map((f) => relative(SRC, f).split(sep).join('/'))
  .filter((f) => !f.startsWith('__tests__/'))

describe('native-import guard', () => {
  it('scans the source tree', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it('imports each native package only in its seam module', () => {
    const offenders: string[] = []
    for (const f of files) {
      for (const s of specifiers(readFileSync(join(SRC, f), 'utf8'))) {
        for (const [pkg, allowed] of Object.entries(SEAMS)) {
          if ((s === pkg || s.startsWith(`${pkg}/`) || s.includes(`/${pkg}`)) && !allowed.includes(f)) offenders.push(`${f} imports ${s}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('imports expo-notifications nowhere', () => {
    const offenders: string[] = []
    for (const f of files) {
      for (const s of specifiers(readFileSync(join(SRC, f), 'utf8'))) {
        if (NEVER.some((n) => s === n || s.startsWith(`${n}/`))) offenders.push(`${f} imports ${s}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('finds a violation when there is one (the matcher works)', () => {
    expect(specifiers(`import * as K from 'expo-keep-awake'\nconst x = await import("expo-sharing")\nexport * from '../../modules/pantri-share-in'`)).toEqual([
      'expo-keep-awake',
      'expo-sharing',
      '../../modules/pantri-share-in',
    ])
  })
})
