// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Something other than the List screen changed the lists (an event from another app): open lists reload. Plain pub/sub, no React. */
const listeners = new Set<() => void>()

export function onListsChanged(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function notifyListsChanged(): void {
  for (const cb of [...listeners]) {
    try {
      cb()
    } catch {
      /* one screen failing must not stop the others */
    }
  }
}
