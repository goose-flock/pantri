// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { FLOCK_PACKAGES } from '@goose/flock-events'
import type { KnownCerts } from '@goose/flock-link/inbox'

/**
 * Play signing certificates Pantri trusts without asking, per sender package. Empty for now: no Play certificate exists yet,
 * and the public debug certificate is never trusted. A build with another certificate asks once ("Accept lists from this Recpy?").
 */
export const KNOWN_CERTS: KnownCerts = { [FLOCK_PACKAGES.recpy]: [] }
