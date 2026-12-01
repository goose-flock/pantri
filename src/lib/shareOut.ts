// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Sending text or a file out through the system share sheet. The only importer of expo-file-system and
 * expo-sharing (native seam). Text: React Native `Share` on a phone, `navigator.share` or the clipboard on the web.
 * The file share is native-only; the web downloads a Blob.
 */
import { Platform, Share } from 'react-native'

/** Opens the share sheet with `text`. Resolves true when something was shared or copied. */
export async function shareText(text: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    const nav = (globalThis as { navigator?: { share?: (d: { text: string }) => Promise<void>; clipboard?: { writeText(t: string): Promise<void> } } }).navigator
    try {
      if (nav?.share) await nav.share({ text })
      else if (nav?.clipboard) await nav.clipboard.writeText(text)
      else return false
      return true
    } catch {
      return false
    }
  }
  const r = await Share.share({ message: text })
  return r.action !== Share.dismissedAction
}

/** Writes `content` to the cache as `filename` and opens the share sheet for it (CSV export). Native only; the web downloads a Blob. */
export async function shareFile(filename: string, content: string, mimeType: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    const g = globalThis as { document?: { createElement(t: string): { href: string; download: string; click(): void } } }
    const url = (globalThis as { URL?: { createObjectURL(b: unknown): string } }).URL?.createObjectURL(new Blob([content], { type: mimeType }))
    if (!g.document || !url) return false
    const a = g.document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    return true
  }
  const FileSystem = await import('expo-file-system')
  const Sharing = await import('expo-sharing')
  const file = new FileSystem.File(FileSystem.Paths.cache, filename)
  if (file.exists) file.delete()
  file.create()
  file.write(content)
  if (!(await Sharing.isAvailableAsync())) return false
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename })
  return true
}
