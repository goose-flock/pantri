// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md
// Lists Pantri in Android's share sheet for plain text: an <intent-filter> on .MainActivity with
// action SEND, category DEFAULT and mimeType text/plain. Idempotent: a second prebuild adds nothing. The text itself is
// read by modules/pantri-share-in.
const { withAndroidManifest } = require('expo/config-plugins')

const SEND = 'android.intent.action.SEND'
const DEFAULT = 'android.intent.category.DEFAULT'
const TEXT = 'text/plain'

const isOurs = (f) =>
  (f.action ?? []).some((a) => a.$['android:name'] === SEND) && (f.data ?? []).some((d) => d.$['android:mimeType'] === TEXT)

module.exports = function withShareTarget(config) {
  return withAndroidManifest(config, (c) => {
    const main = c.modResults.manifest.application?.[0]?.activity?.find((a) => a.$['android:name'] === '.MainActivity')
    if (!main) throw new Error('withShareTarget: MainActivity not found in the manifest')
    const filters = (main['intent-filter'] = main['intent-filter'] ?? [])
    if (!filters.some(isOurs)) {
      filters.push({
        action: [{ $: { 'android:name': SEND } }],
        category: [{ $: { 'android:name': DEFAULT } }],
        data: [{ $: { 'android:mimeType': TEXT } }],
      })
    }
    return c
  })
}
