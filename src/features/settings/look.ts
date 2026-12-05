// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Look setting: true black (default), Paper (the light tokens) or like the phone. Stored under `flock.look`, the
 * name the Flock's apps share. No React, so tests can load it.
 */
import type { Repos } from '../../data/repo'
import { LOCAL } from '../../data/keys'

export type LookPref = 'black' | 'paper' | 'phone'

export const LOOK_OPTIONS: readonly { value: LookPref; label: string }[] = [
  { value: 'black', label: 'Black' },
  { value: 'paper', label: 'Paper' },
  { value: 'phone', label: 'Like phone' },
]

/** Anything but a known value is Black: a phone that never chose, and a stray value. */
export const toLook = (v: unknown): LookPref => (v === 'paper' || v === 'phone' ? v : 'black')

export async function loadLook(repos: Repos): Promise<LookPref> {
  return toLook(await repos.local.get<string | null>(LOCAL.look, null))
}

export async function saveLook(repos: Repos, look: LookPref): Promise<void> {
  await repos.local.set(LOCAL.look, look)
}
