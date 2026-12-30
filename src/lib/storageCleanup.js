/**
 * storageCleanup.js — centralized registry of recognized browser storage keys
 * and idempotent cleanup of obsolete entries left behind by earlier versions.
 */

import { DATA_STORES } from './recordStore'

export const STORAGE_SCHEMA_VERSION = 2
export const STORAGE_SCHEMA_VERSION_KEY = 'oa_storage_schema_version'

/**
 * Exact localStorage keys actively read by current features.
 * Any key listed here is strictly preserved during versioned cleanup.
 */
export const RECOGNIZED_LOCAL_STORAGE_KEYS = new Set([
  STORAGE_SCHEMA_VERSION_KEY,
  'OpenAgents_history',
  'recentAgents',
  'OpenAgents_banner_dismissed',
  'OpenAgents_default_provider',
  'OpenAgents_battle_execution_mode',
  'oa_favorites',
  'oa_agent_collections',
  'oa_prompt_history',
  'oa_ratings',
  'oa_rating_votes',
  'oa_run_rating_votes',
  'oa_analytics',
  'oa_analytics_seeded',
  'oa_session_spend',
  'oa_marketplace_listings',
  'oa_marketplace_drafts',
  'oa_marketplace_votes',
  'oa_automations_v2',
  'oa_automation_runs_v2',
  'oa_automation_email_logs_v2',
  'oa_encrypted_vault_v2',
  'oa_automation_run_locks_v2',
  'oa_automation_scheduler_lease_v1',
  'oa_missed_runs_banner_dismissed_at',
  'oa_scheduled_jobs',
  'oa_scheduler_results',
  'oa_execution_traces',
  'oa_battle_results',
  'oa_theme',
  'sidebar-category-collapsed-state',
  'open-agents-workflows',
])

export const RECOGNIZED_LOCAL_STORAGE_PREFIXES = Object.values(DATA_STORES).map((key) => `${key}:`)

/**
 * Legacy plaintext provider keys in localStorage that globalKeys.js migrates
 * into sessionStorage on first read; preserved here so first-read migration
 * is never preempted.
 */
const MIGRATABLE_LEGACY_LOCAL_KEYS = new Set([
  'OpenAgents_openai_key',
  'OpenAgents_anthropic_key',
  'OpenAgents_gemini_key',
  'OpenAgents_openrouter_key',
])

/**
 * Exact sessionStorage keys actively read by current features.
 */
export const RECOGNIZED_SESSION_STORAGE_KEYS = new Set([
  'OpenAgents_openai_key',
  'OpenAgents_anthropic_key',
  'OpenAgents_gemini_key',
  'OpenAgents_openrouter_key',
])

/**
 * Dynamic sessionStorage key prefixes actively read by current features.
 */
export const RECOGNIZED_SESSION_STORAGE_PREFIXES = [
  'oa_apikey_',
  'oa_apikey_expiry_notice_',
  'oa_scheduler_key_',
]

/**
 * Known obsolete storage entries from earlier versions of Open Agents.
 */
export const OBSOLETE_STORAGE_KEYS = [
  'oa_automations_v1',
  'oa_automation_runs_v1',
  'oa_automation_email_logs_v1',
  'oa_encrypted_vault_v1',
  'oa_automation_run_locks_v1',
  'oa_automations',
  'oa_automation_runs',
  'oa_vault',
  'OpenAgents_api_keys',
  'OpenAgents_theme',
  'OpenAgents_favorites',
  'OpenAgents_collections',
  'OpenAgents_prompts',
  'OpenAgents_analytics',
]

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
