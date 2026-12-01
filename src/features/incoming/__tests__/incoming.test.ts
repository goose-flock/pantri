// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseBulk } from '../../../domain/parse'
import { cutOnLine, MAX_INCOMING_BYTES, prepareIncoming } from '../text'

describe('prepareIncoming', () => {
  it('ignores empty text', () => {
    expect(prepareIncoming(null)).toBeNull()
    expect(prepareIncoming(undefined)).toBeNull()
    expect(prepareIncoming('')).toBeNull()
    expect(prepareIncoming('  \n\t ')).toBeNull()
  })
  it('keeps ordinary text, trimmed at the ends', () => {
    expect(prepareIncoming('  500 g flour\n2 onions\n')).toBe('500 g flour\n2 onions')
  })
  it('cuts at 16 KB on the last new line before the limit', () => {
    const line = 'x'.repeat(99) + '\n'
    const text = line.repeat(300) // 30,000 bytes
    const out = prepareIncoming(text)!
    expect(new TextEncoder().encode(out).length).toBeLessThanOrEqual(MAX_INCOMING_BYTES)
    expect(out.endsWith('x')).toBe(true)
    expect(out.split('\n').every((l) => l.length === 99)).toBe(true)
    expect(out.split('\n')).toHaveLength(163)
  })
  it('counts bytes, not characters, and never splits a character', () => {
    const out = cutOnLine('é'.repeat(10_000), 100)
    expect(new TextEncoder().encode(out).length).toBe(100)
    const emoji = cutOnLine('🥛'.repeat(100), 10)
    expect(emoji).toBe('🥛🥛')
  })
  it('cuts hard when there is no new line to cut at', () => {
    expect(cutOnLine('a'.repeat(50), 10)).toBe('a'.repeat(10))
  })
  it('leaves short text alone', () => {
    expect(cutOnLine('milk\neggs')).toBe('milk\neggs')
  })
  it('Recpy "send as text" arrives as the same four items', () => {
    const shared = prepareIncoming('500 g flour\n2 onions\n1 bunch parsley (optional)\nsalt\n')!
    expect(parseBulk(shared).items.map((i) => i.name)).toEqual(['flour', 'onions', 'parsley', 'salt'])
  })
})

describe('the config plugins', () => {
  const req = createRequire(join(process.cwd(), 'package.json'))
  const manifest = () => ({ manifest: { application: [{ activity: [{ $: { 'android:name': '.MainActivity' } }] }] } })
  async function run(plugin: string, m: ReturnType<typeof manifest>, times = 2) {
    const withPlugin = req(plugin) as (c: unknown) => { mods: { android: { manifest: (c: unknown) => Promise<unknown> } } }
    const config = withPlugin({ name: 'Pantri', slug: 'pantri' })
    for (let i = 0; i < times; i++) await config.mods.android.manifest({ ...config, modResults: m, modRequest: { introspect: false }, modRawConfig: config })
  }
  const main = (m: ReturnType<typeof manifest>) => m.manifest.application[0].activity[0] as Record<string, any>

  it('withShareTarget adds one SEND text/plain intent filter, however often it runs', async () => {
    const m = manifest()
    await run('./plugins/withShareTarget', m, 3)
    const filters = main(m)['intent-filter']
    expect(filters).toHaveLength(1)
    expect(filters[0].action[0].$['android:name']).toBe('android.intent.action.SEND')
    expect(filters[0].category[0].$['android:name']).toBe('android.intent.category.DEFAULT')
    expect(filters[0].data[0].$['android:mimeType']).toBe('text/plain')
  })

  it('withShareTarget keeps the filters that are already there', async () => {
    const m = manifest()
    main(m)['intent-filter'] = [{ action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }] }]
    await run('./plugins/withShareTarget', m)
    expect(main(m)['intent-filter']).toHaveLength(2)
  })

  it('withLauncherShortcut points MainActivity at shortcuts.xml once', async () => {
    const m = manifest()
    await run('./plugins/withLauncherShortcut', m, 3)
    const meta = main(m)['meta-data']
    expect(meta).toHaveLength(1)
    expect(meta[0].$).toEqual({ 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' })
  })
})
