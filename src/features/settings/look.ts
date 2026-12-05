// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Look setting: true black (default), Paper (the light tokens) or like the phone. Stored under `flock.look`, the
 * name the Flock's apps share (the type, key and parser are the kit's `Look`, `LOOK_KEY`, `parseLook`). No React, so tests can load it.
 */
import { parseLook, type Look } from '@goose/tokens'
import type { Repos } from '../../data/repo'
import { LOCAL } from '../../data/keys'

export const LOOK_OPTIONS: readonly { value: Look; label: string }[] = [
  { value: 'black', label: 'Black' },
  { value: 'paper', label: 'Paper' },
  { value: 'phone', label: 'Like phone' },
]

export async function loadLook(repos: Repos): Promise<Look> {
  return parseLook(await repos.local.get<string | null>(LOCAL.look, null))
}

export async function saveLook(repos: Repos, look: Look): Promise<void> {
  await repos.local.set(LOCAL.look, look)
}
