#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Release AAB for Google Play. For now it is signed with the DEBUG keystore (Play will reject it).
# Needs JAVA_HOME and ANDROID_HOME in the environment.
# Usage: npm run build:aab [out.aab]   (ARCHS, WORKERS, CLEAN=1 optional; default ARCHS = all four ABIs)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-android/app-release.aab}"
# JAVA_HOME (a JDK) and ANDROID_HOME (the Android SDK) come from the environment.
: "${JAVA_HOME:?set JAVA_HOME to a JDK, for example JAVA_HOME=/path/to/jdk}"
: "${ANDROID_HOME:?set ANDROID_HOME to the Android SDK, for example ANDROID_HOME=/path/to/android-sdk}"
export NODE_ENV=production EXPO_NO_TELEMETRY=1
export PATH="$JAVA_HOME/bin:$PATH"
if [ -n "${CLEAN:-}" ] || [ ! -d android ]; then
  nice -n 15 npx expo prebuild --platform android --clean --no-install >/dev/null
fi
echo "NOTE: debug-signed AAB, not uploadable to Play." >&2
# ionice -c3 can fail with EPERM in some environments: use it only where it works
IONICE=""
if command -v ionice >/dev/null 2>&1 && ionice -c3 true 2>/dev/null; then IONICE="ionice -c3"; fi
(cd android && nice -n 15 $IONICE timeout 1800 ./gradlew --no-daemon -q --max-workers="${WORKERS:-2}" bundleRelease ${ARCHS:+-PreactNativeArchitectures="$ARCHS"})
cp android/app/build/outputs/bundle/release/app-release.aab "$OUT"; ls -la "$OUT"; echo "$PWD/$OUT"
