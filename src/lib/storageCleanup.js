/**
 * storageCleanup.js — idempotent cleanup of obsolete browser storage entries
 * left behind by earlier versions, driven by the authoritative registry in
 * storageKeys.js.
 */

import { DATA_STORES } from './recordStore'
import {
  LEGACY_MIGRATABLE_LOCAL_KEYS,
  LOCAL_STORAGE_KEYS,
  OBSOLETE_STORAGE_KEYS,
  SESSION_STORAGE_KEY_PREFIXES,
  SESSION_STORAGE_KEYS,
} from './storageKeys'

export const STORAGE_SCHEMA_VERSION = 2
export const STORAGE_SCHEMA_VERSION_KEY = 'oa_storage_schema_version'

/**
 * Exact localStorage keys actively read by current features.
 * Re-exported from storageKeys.js so cleanup never drifts from the registry.
 */
export const RECOGNIZED_LOCAL_STORAGE_KEYS = LOCAL_STORAGE_KEYS

/**
 * Dynamic localStorage key prefixes used by recordStore.js for per-record
 * fallback entries when IndexedDB is unavailable.
 */
export const RECOGNIZED_LOCAL_STORAGE_PREFIXES = Object.values(DATA_STORES).map((key) => `${key}:`)

/**
 * Exact sessionStorage keys actively read by current features.
 */
export const RECOGNIZED_SESSION_STORAGE_KEYS = SESSION_STORAGE_KEYS

/**
 * Dynamic sessionStorage key prefixes actively read by current features.
 */
export const RECOGNIZED_SESSION_STORAGE_PREFIXES = SESSION_STORAGE_KEY_PREFIXES

export { OBSOLETE_STORAGE_KEYS }

const MIGRATABLE_LEGACY_LOCAL_KEYS = LEGACY_MIGRATABLE_LOCAL_KEYS

const APP_KEY_PREFIXES = ['oa_', 'OpenAgents_', 'open-agents-']

function listKeys(storage) {
  if (!storage) return []
  try {
    const keys = []
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (typeof key === 'string') keys.push(key)
    }
    return keys
  } catch {
    return []
  }
}

function isObsoleteLocalKey(key) {
  if (RECOGNIZED_LOCAL_STORAGE_KEYS.has(key)) return false
  if (RECOGNIZED_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) return false
  if (MIGRATABLE_LEGACY_LOCAL_KEYS.has(key)) return false
  if (OBSOLETE_STORAGE_KEYS.includes(key)) return true
  return APP_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
}

function isObsoleteSessionKey(key) {
  if (RECOGNIZED_SESSION_STORAGE_KEYS.has(key)) return false
  if (RECOGNIZED_SESSION_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) return false
  if (OBSOLETE_STORAGE_KEYS.includes(key)) return true
  return APP_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
}

/**
 * Sweep obsolete storage entries left by earlier builds while leaving all
 * active feature data and third-party keys (such as Supabase auth) intact.
 *
 * @param {{ local?: Storage | null, session?: Storage | null, force?: boolean }} [options]
 * @returns {{ removedLocal: string[], removedSession: string[], version: number }}
 */
export function cleanupObsoleteStorage({
  local = typeof globalThis !== 'undefined' ? globalThis.localStorage : null,
  session = typeof globalThis !== 'undefined' ? globalThis.sessionStorage : null,
  force = false,
} = {}) {
  const removedLocal = []
  const removedSession = []

  if (local) {
    let currentVersion = 0
    try {
      currentVersion = Number(local.getItem(STORAGE_SCHEMA_VERSION_KEY)) || 0
    } catch {
      currentVersion = 0
    }

    if (force || currentVersion < STORAGE_SCHEMA_VERSION) {
      for (const key of listKeys(local)) {
        if (isObsoleteLocalKey(key)) {
          try {
            local.removeItem(key)
            removedLocal.push(key)
          } catch {
            // Ignore read-only or blocked storage failures.
          }
        }
      }

      try {
        local.setItem(STORAGE_SCHEMA_VERSION_KEY, String(STORAGE_SCHEMA_VERSION))
      } catch {
        // Ignore quota or blocked storage errors.
      }
    }
  }

  if (session) {
    for (const key of listKeys(session)) {
      if (isObsoleteSessionKey(key)) {
        try {
          session.removeItem(key)
          removedSession.push(key)
        } catch {
          // Ignore blocked sessionStorage errors.
        }
      }
    }
  }

  return {
    removedLocal,
    removedSession,
    version: STORAGE_SCHEMA_VERSION,
  }
}
