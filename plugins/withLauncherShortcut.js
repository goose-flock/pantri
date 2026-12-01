// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md
// A static launcher shortcut "Add to list": long-press Pantri's icon, tap it, and the writing view
// opens for the current list (`pantri://write`). Writes res/xml/shortcuts.xml and the ic_shortcut_add vector (a plus in the
// Pantri accent on a black circle), and points .MainActivity at the shortcuts with <meta-data>. Idempotent.
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')
const fs = require('node:fs')
const path = require('node:path')

const META = 'android.app.shortcuts'
const ACCENT = '#b26b4f'

const shortcutsXml = (applicationId) => `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
  <shortcut
    android:shortcutId="add"
    android:enabled="true"
    android:icon="@drawable/ic_shortcut_add"
    android:shortcutShortLabel="@string/shortcut_add_short"
    android:shortcutLongLabel="@string/shortcut_add_long">
    <intent
      android:action="android.intent.action.VIEW"
      android:targetPackage="${applicationId}"
      android:data="pantri://write" />
  </shortcut>
</shortcuts>
`

// Labels live in strings.xml-free form: Android reads literal labels fine, but the schema asks for resources, so the
// plugin writes a small values file of its own (never touching the app's strings.xml).
const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="shortcut_add_short">Add to list</string>
  <string name="shortcut_add_long">Add to the shopping list</string>
</resources>
`

const iconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path android:fillColor="#000000" android:pathData="M12,12m-12,0a12,12 0 1,1 24,0a12,12 0 1,1 -24,0" />
  <path android:fillColor="${ACCENT}" android:pathData="M11,6h2v5h5v2h-5v5h-2v-5h-5v-2h5z" />
</vector>
`

function write(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body)
}

module.exports = function withLauncherShortcut(config) {
  config = withAndroidManifest(config, (c) => {
    const main = c.modResults.manifest.application?.[0]?.activity?.find((a) => a.$['android:name'] === '.MainActivity')
    if (!main) throw new Error('withLauncherShortcut: MainActivity not found in the manifest')
    const meta = (main['meta-data'] = main['meta-data'] ?? [])
    if (!meta.some((m) => m.$['android:name'] === META)) {
      meta.push({ $: { 'android:name': META, 'android:resource': '@xml/shortcuts' } })
    }
    return c
  })
  return withDangerousMod(config, [
    'android',
    (c) => {
      const res = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res')
      const applicationId = c.android?.package ?? 'eu.gooseapps.flock.pantri'
      write(path.join(res, 'xml', 'shortcuts.xml'), shortcutsXml(applicationId))
      write(path.join(res, 'values', 'pantri_shortcuts.xml'), stringsXml)
      write(path.join(res, 'drawable', 'ic_shortcut_add.xml'), iconXml)
      return c
    },
  ])
}
