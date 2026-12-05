# Pantri

Pantri is the groceries and pantry app of The Goose Flock, for Android. Write the list in one go, walk the shop one
aisle at a time, and share a list with another phone by a six-character code. It runs on the phone, works offline and
is free. The pantry screen shows what to use soon, what is running low and what you have, with an optional reminder before
things go off.

## Status

In development. Android first. Package `eu.gooseapps.flock.pantri`. Official builds: not published yet.

## What it does

- **Write.** Type, or dictate with your keyboard, the whole week in one view ("2 kg rice, milk x2, eggs") and see it sorted into aisles as you type.
- **Walk.** Tick items off in your store's aisle order. Pantri learns the order from how you walk the shop and offers to save it.
- **Stores, staples, lists.** Aisle order per store, saved sets of staples, several lists, an optional due time.
- **Shared lists.** Share a list with a code; every phone keeps its own copy and they merge when they are online.
- **Offline.** Everything except sharing works without a connection. Items are sorted into aisles by a keyword table on the phone.
- **Other apps.** Text shared from another Android app lands in the writing view. Recpy (and later other Flock apps) can add items to your list with `pantri.add_items` over flock-link ([handoff](docs/handoff.md)); Pantri asks once before trusting a build it cannot verify.

## Build from source

Requirements: Node.js 22.18 or newer (the tests use `node:sqlite`), npm, and for Android builds a JDK and the Android SDK.

```sh
npm ci
npx expo run:android      # debug build on a connected device or emulator
npm test                  # unit tests (vitest)
npm run typecheck
npm run lint
```

Release builds: `npm run build:apk` (standalone test APK) and `npm run build:aab` (Android App Bundle). Both read
`JAVA_HOME` and `ANDROID_HOME` from the environment and are signed with the debug keystore; a debug-signed AAB cannot be
uploaded to Google Play. `versionCode` is a manual integer in `app.json`.

## Layout

`src/app` holds the screens (Expo Router), `src/features` the feature code, `src/domain` the pure logic (parsing, units,
the aisle categoriser, merge rules), `src/data` the SQLite data layer, `src/service` the operations that combine them and
`src/share` the shared-list client. `modules/` has local native modules for the share target and the use-soon reminders, `plugins/` the Expo config
plugins, `vendor/` the Goose Flock packages Pantri depends on and `assets/icons` the launcher icon sets.

More in `docs/`: [data layer](docs/README-data.md), [data model](docs/data-model.md), [merge rules for shared lists](docs/merge-semantics.md),
[Handoff from other apps](docs/handoff.md) and the [HTTP contract](docs/api.md).

## Privacy

Your lists, stores and settings stay on the phone, in a local database. The app has no account, no analytics and asks
for no Android permissions beyond network access and vibration (for haptic feedback), except one: the use-soon reminder
(on by default, and you can turn it off) asks once to show notifications, when you save the first pantry item with a
best-before date. The app also holds Android's "run at start" permission (no prompt) so reminders survive a restart. Reminders are scheduled on the phone with Android's own alarm and notification services and nothing is
sent: there is no push service, and no Firebase or Google Play Services code in the app.

The one thing that leaves the phone is a list you choose to share. Sharing sends the list's name and due time, and each item as stored (name, amount, aisle, note, price, the recipe it
came from, its tick, and the name you set in Settings), and a random id this phone made for itself to
`pantri-api.gooseapps.eu`, which stores it in plain text while the list is shared and keeps it in step between the
phones that joined with the code. Which store a phone uses and its order of lists stay on that phone. When the last phone stops
sharing, or after 30 days in which no phone syncs, the server deletes the list. See the [HTTP contract](docs/api.md).

## Contributing

See the [contributing guide](https://github.com/goose-flock/.github/blob/main/CONTRIBUTING.md). Contributions are accepted under a [contributor licence agreement](https://github.com/goose-flock/.github/blob/main/CLA.md).

## Licence

Pantri is free software, licensed under the [GNU Affero General Public License version 3 only](LICENSE) (`AGPL-3.0-only`). Copyright (C) 2026 Goose Data SRL.

An [additional permission](ADDITIONAL-PERMISSION.md) allows the app to be combined with Google Play client libraries, such as the Play Billing Library; you may remove it from copies you distribute.

The name Pantri, The Goose Flock name, the Goose Flock logo and the app icon belong to Goose Data SRL and are not covered by the licence: forks must use their own name, icon and package id ([TRADEMARKS.md](https://github.com/goose-flock/.github/blob/main/TRADEMARKS.md)).

Data files, fonts and third-party material have their own licences, and the documentation is CC BY 4.0 except the names, the Goose Flock logo, app icons, splash art and screenshots showing them, which are not licensed (TRADEMARKS.md): see [docs/licences.md](docs/licences.md).

Self-built and forked builds: community support only.
