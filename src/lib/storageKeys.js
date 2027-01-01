/**
 * storageKeys.js — single source of truth for app-owned browser storage keys.
 *
 * Naming convention for all NEW keys:
 *   oa_<snake_case>          (optional trailing _v<number> for versioned schemas)
 *   oa_<snake_case>_         (trailing underscore for dynamic key prefixes)
 *
 * Existing keys that predate this convention are explicitly registered as
 * `grandfathered` so user data is preserved without breaking migrations.
 * Add new datasets by registering them in STORAGE_REGISTRY below rather than
 * inventing literal key strings inside feature modules.
 */

export const CANONICAL_STORAGE_KEY_PREFIX = 'oa_'

export const CANONICAL_KEY_PATTERN = /^oa_[a-z0-9]+(?:_[a-z0-9]+)*(?:_v[0-9]+)?$/
export const CANONICAL_PREFIX_PATTERN = /^oa_[a-z0-9]+(?:_[a-z0-9]+)*_$/

const defineEntry = (key, store, owner, options = {}) =>
  Object.freeze({
    key,
    store,
    owner,
    status: options.status || 'canonical',
    ...(options.note ? { note: options.note } : {}),
    ...(options.allowCrossStore ? { allowCrossStore: true } : {}),
    ...(options.allowPrefixOverlap ? { allowPrefixOverlap: true } : {}),
  })

/**
 * Authoritative registry of every active app-owned browser storage entry.
 */
export const STORAGE_REGISTRY = Object.freeze([
  // ── Schema & preferences (localStorage) ──────────────────────────────────
  defineEntry('oa_storage_schema_version', 'localStorage', 'storageCleanup.js'),
  defineEntry('oa_theme', 'localStorage', 'theme.js / public/theme-init.js'),
  defineEntry('oa_run_notification_privacy', 'localStorage', 'runNotifications.js'),
  defineEntry('oa_search_history_v1', 'localStorage', 'useSearchHistory.js'),
  defineEntry('oa_missed_runs_banner_dismissed_at', 'localStorage', 'AutomationsPage.jsx'),

  // ── Feature data (localStorage) ──────────────────────────────────────────
  defineEntry('oa_favorites', 'localStorage', 'useFavorites.js'),
  defineEntry('oa_agent_collections', 'localStorage', 'useCollections.js'),
  defineEntry('oa_prompt_history', 'localStorage', 'usePromptHistory.js'),
  defineEntry('oa_ratings', 'localStorage', 'useAgentRatings.js'),
  defineEntry('oa_rating_votes', 'localStorage', 'useAgentRatings.js'),
  defineEntry('oa_run_rating_votes', 'localStorage', 'useAgentRatings.js'),
  defineEntry('oa_analytics', 'localStorage', 'useAnalytics.js'),
  defineEntry('oa_analytics_seeded', 'localStorage', 'useAnalytics.js'),
  defineEntry('oa_session_spend', 'localStorage', 'useSessionSpend.js'),
  defineEntry('oa_marketplace_listings', 'localStorage', 'marketplace.js'),
  defineEntry('oa_marketplace_drafts', 'localStorage', 'marketplace.js'),
  defineEntry('oa_marketplace_votes', 'localStorage', 'marketplace.js'),
  defineEntry('oa_marketplace_reports', 'localStorage', 'marketplaceReports.js'),
  defineEntry('oa_automations_v2', 'localStorage', 'automationsService.js'),
  defineEntry('oa_automation_runs_v2', 'localStorage', 'automationsService.js'),
  defineEntry('oa_automation_email_logs_v2', 'localStorage', 'automationsService.js'),
  defineEntry('oa_encrypted_vault_v2', 'localStorage', 'automationVault.js'),
  defineEntry('oa_automation_run_locks_v2', 'localStorage', 'automationsService.js'),
  defineEntry('oa_automation_scheduler_lease_v1', 'localStorage', 'automationsService.js'),
  defineEntry('oa_scheduled_jobs', 'localStorage', 'useScheduler.js'),
  defineEntry('oa_scheduler_results', 'localStorage', 'useScheduler.js'),
  defineEntry('oa_execution_traces', 'localStorage', 'executionTrace.js'),
  defineEntry('oa_battle_results', 'localStorage', 'battleResults.js'),

  // ── Grandfathered non-canonical keys (localStorage) ──────────────────────
  defineEntry('OpenAgents_history', 'localStorage', 'useHistory.js', {
    status: 'grandfathered',
    note: 'Legacy OpenAgents_* prefix retained to preserve existing run history.',
  }),
  defineEntry('OpenAgents_banner_dismissed', 'localStorage', 'HomePage.jsx', {
    status: 'grandfathered',
    note: 'Legacy OpenAgents_* prefix; new keys must use oa_<snake_case>.',
  }),
  defineEntry('OpenAgents_default_provider', 'localStorage', 'globalKeys.js', {
    status: 'grandfathered',
    note: 'Legacy OpenAgents_* prefix retained for Settings provider preference.',
  }),
  defineEntry('OpenAgents_key_meta', 'localStorage', 'globalKeys.js', {
    status: 'grandfathered',
    note: 'Legacy OpenAgents_* prefix retained for non-secret API key savedAt/lastUsedAt metadata.',
  }),
  defineEntry('OpenAgents_battle_execution_mode', 'localStorage', 'battleExecutionMode.js', {
    status: 'grandfathered',
    note: 'Legacy OpenAgents_* prefix retained for Battle Mode preference.',
  }),
  defineEntry('recentAgents', 'localStorage', 'recentAgents.js', {
    status: 'grandfathered',
    note: 'Unprefixed camelCase legacy key; new keys must use oa_<snake_case>.',
  }),
  defineEntry('sidebar-category-collapsed-state', 'localStorage', 'Sidebar.jsx', {
    status: 'grandfathered',
    note: 'Unprefixed kebab-case legacy key; new keys must use oa_<snake_case>.',
  }),
  defineEntry('open-agents-workflows', 'localStorage', 'useWorkflows.js', {
    status: 'grandfathered',
    note: 'Legacy open-agents-* prefix; new keys must use oa_<snake_case>.',
  }),

  // ── Active sessionStorage keys (grandfathered legacy names) ──────────────
  defineEntry('OpenAgents_openai_key', 'sessionStorage', 'globalKeys.js', {
    status: 'grandfathered',
    allowCrossStore: true,
    note: 'Legacy OpenAgents_* name; first-read migrates any legacy localStorage copy into sessionStorage.',
  }),
  defineEntry('OpenAgents_anthropic_key', 'sessionStorage', 'globalKeys.js', {
    status: 'grandfathered',
    allowCrossStore: true,
    note: 'Legacy OpenAgents_* name; first-read migrates any legacy localStorage copy into sessionStorage.',
  }),
  defineEntry('OpenAgents_gemini_key', 'sessionStorage', 'globalKeys.js', {
    status: 'grandfathered',
    allowCrossStore: true,
    note: 'Legacy OpenAgents_* name; first-read migrates any legacy localStorage copy into sessionStorage.',
  }),
  defineEntry('OpenAgents_openrouter_key', 'sessionStorage', 'globalKeys.js', {
    status: 'grandfathered',
    allowCrossStore: true,
    note: 'Legacy OpenAgents_* name; first-read migrates any legacy localStorage copy into sessionStorage.',
  }),

  // ── Dynamic sessionStorage key prefixes ──────────────────────────────────
  defineEntry('oa_apikey_', 'sessionPrefix', 'useApiKey.js'),
  defineEntry('oa_apikey_expiry_notice_', 'sessionPrefix', 'useApiKey.js', {
    allowPrefixOverlap: true,
    note: 'Existing namespace under oa_apikey_; new dynamic prefixes must not overlap existing prefixes.',
  }),
  defineEntry('oa_scheduler_key_', 'sessionPrefix', 'useScheduler.js'),
])

/**
 * Legacy plaintext provider keys in localStorage that globalKeys.js migrates
 * into sessionStorage on first read; preserved during cleanup so migration
 * is never preempted.
 */
export const LEGACY_MIGRATABLE_LOCAL_KEYS = new Set([
  'OpenAgents_openai_key',
  'OpenAgents_anthropic_key',
  'OpenAgents_gemini_key',
  'OpenAgents_openrouter_key',
])

/**
 * Retired storage keys from earlier versions of Open Agents.
 */
export const OBSOLETE_STORAGE_KEYS = Object.freeze([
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
])

/**
 * Non-Web-Storage identifiers (custom events, BroadcastChannel, IndexedDB)
 * that intentionally share app prefixes but are not localStorage/sessionStorage keys.
 */
export const NON_STORAGE_IDENTIFIERS = new Set([
  'oa_analytics_update',
  'oa_activity_update',
  'oa_search_history_update',
  'open-agents-automation-scheduler',
  'open-agents-secure-keystore',
  'open-agents-data',
])

export const LOCAL_STORAGE_KEYS = new Set(
  STORAGE_REGISTRY.filter((entry) => entry.store === 'localStorage').map((entry) => entry.key)
)

export const SESSION_STORAGE_KEYS = new Set(
  STORAGE_REGISTRY.filter((entry) => entry.store === 'sessionStorage').map((entry) => entry.key)
)

export const SESSION_STORAGE_KEY_PREFIXES = Object.freeze(
  STORAGE_REGISTRY.filter((entry) => entry.store === 'sessionPrefix').map((entry) => entry.key)
)

export const GRANDFATHERED_STORAGE_KEYS = Object.freeze(
  Object.fromEntries(
    STORAGE_REGISTRY.filter((entry) => entry.status === 'grandfathered').map((entry) => [
      entry.key,
      entry.note || 'Legacy key retained for backward compatibility.',
    ])
  )
)

export function isCanonicalStorageKey(key, { prefix = false } = {}) {
  if (typeof key !== 'string' || !key) return false
  return prefix ? CANONICAL_PREFIX_PATTERN.test(key) : CANONICAL_KEY_PATTERN.test(key)
}

/**
 * Validate a storage registry array for naming compliance, duplicate entries,
 * cross-store shadowing, and dynamic prefix collisions.
 *
 * @param {Array<{ key: string, store: string, owner: string, status: string, note?: string, allowCrossStore?: boolean }>} [entries]
 * @returns {string[]} List of validation error messages (empty when valid).
 */
export function validateStorageRegistry(entries = STORAGE_REGISTRY) {
  const errors = []
  const seenByStore = new Map()
  const storesByKey = new Map()
  const prefixes = []

  for (const entry of entries) {
    if (!entry || typeof entry.key !== 'string' || !entry.key.trim()) {
      errors.push('Registry entry is missing a non-empty string key.')
      continue
    }
    const { key, store, status, note, allowCrossStore } = entry
    if (!['localStorage', 'sessionStorage', 'sessionPrefix'].includes(store)) {
      errors.push(`Key "${key}" has unsupported store "${store}".`)
      continue
    }
    if (!['canonical', 'grandfathered'].includes(status)) {
      errors.push(`Key "${key}" has unsupported status "${status}".`)
      continue
    }

    const storeKey = `${store}:${key}`
    if (seenByStore.has(storeKey)) {
      errors.push(`Duplicate registry entry "${key}" in ${store}.`)
    }
    seenByStore.set(storeKey, entry)

    if (!storesByKey.has(key)) storesByKey.set(key, [])
    storesByKey.get(key).push({ store, allowCrossStore: Boolean(allowCrossStore) })

    if (status === 'canonical') {
      const valid = isCanonicalStorageKey(key, { prefix: store === 'sessionPrefix' })
      if (!valid) {
        errors.push(
          `Canonical ${store} key "${key}" must match ${
            store === 'sessionPrefix' ? CANONICAL_PREFIX_PATTERN : CANONICAL_KEY_PATTERN
          }.`
        )
      }
    } else if (!note) {
      errors.push(`Grandfathered key "${key}" must include a note pointing to the convention.`)
    }

    if (store === 'sessionPrefix') {
      prefixes.push({ key, allowPrefixOverlap: Boolean(entry.allowPrefixOverlap) })
    }
  }

  for (const [key, occurrences] of storesByKey.entries()) {
    const distinctStores = new Set(occurrences.map((o) => o.store))
    if (distinctStores.size > 1 && occurrences.some((o) => !o.allowCrossStore)) {
      errors.push(
        `Cross-store shadowing detected for "${key}" across ${[...distinctStores].join(', ')}.`
      )
    }
  }

  for (let i = 0; i < prefixes.length; i += 1) {
    for (let j = 0; j < prefixes.length; j += 1) {
      if (i === j) continue
      if (prefixes[i].key.startsWith(prefixes[j].key) && !prefixes[i].allowPrefixOverlap) {
        errors.push(`Dynamic prefix "${prefixes[i].key}" overlaps with "${prefixes[j].key}".`)
      }
    }
  }

  for (const entry of entries) {
    if (entry.store === 'sessionPrefix') continue
    for (const prefix of prefixes) {
      if (entry.key.startsWith(prefix.key)) {
        errors.push(`Static key "${entry.key}" collides with dynamic prefix "${prefix.key}".`)
      }
    }
  }

  return errors
}

export function listAllRegisteredKeys() {
  return new Set([
    ...LOCAL_STORAGE_KEYS,
    ...SESSION_STORAGE_KEYS,
    ...SESSION_STORAGE_KEY_PREFIXES,
    ...LEGACY_MIGRATABLE_LOCAL_KEYS,
    ...OBSOLETE_STORAGE_KEYS,
  ])
}
