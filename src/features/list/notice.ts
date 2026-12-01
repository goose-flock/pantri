// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * A line another screen wants the List to show when it comes back to the front: "Added 14 · Milk to 2 L" after the
 * writing view, "Shop finished · 12 cleared · Undo" after Finish, an Undo for a removal. In memory on purpose.
 */
export interface Notice {
  text: string
  /** gives the line an Undo for 5 s; without it the line is a toast for 3 s */
  undo?: () => Promise<void>
}

let pending: Notice | null = null

export function setNotice(n: Notice): void {
  pending = n
}

/** Returns the waiting notice once and clears it. */
export function takeNotice(): Notice | null {
  const n = pending
  pending = null
  return n
}
