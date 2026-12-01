// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The pure part of the share target: what to do with text that arrived from another app. */

/** At most this many bytes of UTF-8 are used; the Android module cuts the same way before it hands the text over. */
export const MAX_INCOMING_BYTES = 16 * 1024

function utf8Size(cp: number): number {
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4
}

/** Cuts `text` to `maxBytes` of UTF-8 at the last new line before the limit (at a character boundary when there is none). */
export function cutOnLine(text: string, maxBytes = MAX_INCOMING_BYTES): string {
  let bytes = 0
  let end = 0
  while (end < text.length) {
    const cp = text.codePointAt(end)!
    const size = utf8Size(cp)
    if (bytes + size > maxBytes) break
    bytes += size
    end += cp > 0xffff ? 2 : 1
  }
  if (end >= text.length) return text
  const nl = text.lastIndexOf('\n', end - 1)
  return nl > 0 ? text.slice(0, nl) : text.slice(0, end)
}

/** Empty text is ignored (null); anything else is trimmed at the ends and cut at 16 KB on a line boundary. */
export function prepareIncoming(text: string | null | undefined): string | null {
  if (typeof text !== 'string') return null
  const t = cutOnLine(text).trim()
  return t ? t : null
}
