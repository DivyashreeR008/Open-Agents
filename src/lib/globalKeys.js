/**
 * globalKeys.js — manages saved API keys for the current browser session.
 *
 * API keys are secrets, so they live in sessionStorage (cleared when the tab
 * closes) wrapped with an 8-hour expiry — matching the policy already used in
 * useApiKey.js. They are NOT written to localStorage, which would persist them
 * indefinitely in plaintext and defeat that policy. The non-sensitive
 * default-provider preference and non-secret usage timestamps stay in localStorage.
 *
 * Note: sessionStorage is still readable by injected scripts, so it does not by
 * itself protect keys from XSS — the 8-hour expiry only bounds the exposure
 * window. Stronger protection would require a server-side session or an
 * HttpOnly cookie for the secret material.
 *
 * Session key names:
 *   OpenAgents_openai_key
 *   OpenAgents_anthropic_key
 *   OpenAgents_gemini_key
 *   OpenAgents_openrouter_key
 * Preference name (localStorage):
 *   OpenAgents_default_provider
 * Non-secret usage metadata (localStorage):
 *   OpenAgents_key_meta
 */

const KEYS = {
  openai: 'OpenAgents_openai_key',
  anthropic: 'OpenAgents_anthropic_key',
  gemini: 'OpenAgents_gemini_key',
  openrouter: 'OpenAgents_openrouter_key',
}
const DEFAULT_PROVIDER_KEY = 'OpenAgents_default_provider'
const KEY_META_STORAGE_KEY = 'OpenAgents_key_meta'
const EXPIRY_MS = 8 * 60 * 60 * 1000 // 8 hours, matching useApiKey.js
const DAY_MS = 24 * 60 * 60 * 1000
export const STALE_KEY_THRESHOLD_DAYS = 60

function safeStorage(action, fallback = null) {
  try {
    return action()
  } catch {
    return fallback
  }
}

function writeStorage(action) {
  try {
    action()
    return true
  } catch {
    return false
  }
}

function probeStorage(name) {
  try {
    const storage = globalThis[name]
    if (!storage) return false
    const probeKey = `__oa_storage_probe_${Date.now()}_${Math.random()}`
    storage.setItem(probeKey, '1')
    storage.removeItem(probeKey)
    return true
  } catch {
    return false
  }
}

/**
 * Report whether the storage used by API keys and the default provider can be
 * written. A failed probe means the Settings page must explain the condition
 * before the user spends time entering a key that cannot be saved.
 *
 * @returns {{ sessionAvailable: boolean, localAvailable: boolean }}
 */
export function getKeyStorageStatus() {
  return {
    sessionAvailable: probeStorage('sessionStorage'),
    localAvailable: probeStorage('localStorage'),
  }
}

function readAllKeyMeta() {
  const raw = safeStorage(() => localStorage.getItem(KEY_META_STORAGE_KEY))
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeAllKeyMeta(meta) {
  const entries = Object.entries(meta || {}).filter(([, v]) => v && typeof v === 'object')
  if (entries.length === 0) {
    safeStorage(() => localStorage.removeItem(KEY_META_STORAGE_KEY))
    return
  }
  safeStorage(() =>
    localStorage.setItem(KEY_META_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
  )
}

function setProviderMeta(provider, patch) {
  if (!KEYS[provider]) return
  const all = readAllKeyMeta()
  const existing = all[provider] && typeof all[provider] === 'object' ? all[provider] : {}
  all[provider] = { ...existing, ...patch }
  writeAllKeyMeta(all)
}

function removeProviderMeta(provider) {
  const all = readAllKeyMeta()
  if (Object.prototype.hasOwnProperty.call(all, provider)) {
    delete all[provider]
    writeAllKeyMeta(all)
  }
}

/**
 * Read a secret from sessionStorage, honoring its expiry. Also removes any
 * legacy plaintext key an older version may have left in localStorage.
 */
function readSecret(storageKey) {
  const legacy = safeStorage(() => localStorage.getItem(storageKey))
  if (legacy !== null) {
    safeStorage(() => localStorage.removeItem(storageKey))
    if (legacy !== '' && safeStorage(() => sessionStorage.getItem(storageKey)) === null) {
      writeSecret(storageKey, legacy)
    }
  }

  const raw = safeStorage(() => sessionStorage.getItem(storageKey))
  if (!raw) return ''
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || typeof parsed.key !== 'string' || !parsed.key) {
      safeStorage(() => sessionStorage.removeItem(storageKey))
      return ''
    }
    const expiresAt = Number(parsed.expiresAt)
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
      safeStorage(() => sessionStorage.removeItem(storageKey))
      return ''
    }
    return parsed.key
  } catch {
    if (raw.trim()) writeSecret(storageKey, raw)
    return raw
  }
}

/**
 * Store a secret in sessionStorage with a fresh 8-hour expiry.
 * @returns {boolean} whether the write succeeded
 */
function writeSecret(storageKey, value) {
  return writeStorage(() =>
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        key: value,
        expiresAt: Date.now() + EXPIRY_MS,
      })
    )
  )
}

/**
 * Read all globally saved keys.
 * @returns {{ openai: string, anthropic: string, gemini: string, openrouter: string, defaultProvider: string }}
 */
export function getGlobalKeys() {
  const keys = {
    openai: readSecret(KEYS.openai),
    anthropic: readSecret(KEYS.anthropic),
    gemini: readSecret(KEYS.gemini),
    openrouter: readSecret(KEYS.openrouter),
  }

  let defaultProvider = safeStorage(() => localStorage.getItem(DEFAULT_PROVIDER_KEY)) || ''
  if (defaultProvider && !keys[defaultProvider]?.trim()) {
    safeStorage(() => localStorage.removeItem(DEFAULT_PROVIDER_KEY))
    defaultProvider = ''
  }

  return { ...keys, defaultProvider }
}

/**
 * Save keys. Only saves non-empty values — passing an empty string does NOT
 * overwrite an existing saved key. To explicitly clear a key use clearGlobalKey(provider).
 */
export function saveGlobalKeys({ openai, anthropic, gemini, openrouter, defaultProvider } = {}) {
  const edits = { openai, anthropic, gemini, openrouter }
  const stored = []
  const skipped = []
  const failed = []

  Object.entries(edits).forEach(([provider, value]) => {
    if (value === undefined) return
    const trimmed = value.trim()
    if (trimmed === '') {
      skipped.push(provider)
      return
    }
    const existingKey = readSecret(KEYS[provider])
    if (writeSecret(KEYS[provider], trimmed)) {
      stored.push(provider)
      const now = Date.now()
      const currentMeta = readAllKeyMeta()[provider]
      if (!currentMeta || existingKey !== trimmed) {
        setProviderMeta(provider, { savedAt: now, lastUsedAt: null })
      }
    } else {
      failed.push(provider)
    }
  })

  let savedDefault
  let defaultProviderFailed = false
  if (defaultProvider !== undefined) {
    savedDefault = defaultProvider.trim()
    const persisted =
      savedDefault === ''
        ? writeStorage(() => localStorage.removeItem(DEFAULT_PROVIDER_KEY))
        : writeStorage(() => localStorage.setItem(DEFAULT_PROVIDER_KEY, savedDefault))
    if (!persisted) defaultProviderFailed = true
  }

  return { stored, skipped, failed, defaultProvider: savedDefault, defaultProviderFailed }
}

/**
 * Record when a saved key was last actually used.
 * Only updates metadata if the provider currently has a saved key (and, when
 * `apiKey` is supplied, matches that saved key so one-off keys don't mask a
 * stale saved credential).
 */
export function recordKeyUsage(provider, apiKey = null, timestamp = Date.now()) {
  if (!KEYS[provider]) return false
  const saved = readSecret(KEYS[provider])
  if (!saved) return false
  if (typeof apiKey === 'string' && apiKey.trim() !== '' && apiKey.trim() !== saved.trim()) {
    return false
  }
  const existing = readAllKeyMeta()[provider] || {}
  setProviderMeta(provider, {
    savedAt: Number.isFinite(Number(existing.savedAt)) ? Number(existing.savedAt) : timestamp,
    lastUsedAt: timestamp,
  })
  return true
}

/**
 * Read non-secret usage timestamps for each provider.
 * @returns {Record<string, { savedAt: number | null, lastUsedAt: number | null }>}
 */
export function getKeyUsageMetadata() {
  const all = readAllKeyMeta()
  const result = {}
  Object.keys(KEYS).forEach((provider) => {
    const entry = all[provider]
    if (entry && typeof entry === 'object') {
      const savedAt = Number(entry.savedAt)
      const lastUsedAt = Number(entry.lastUsedAt)
      result[provider] = {
        savedAt: Number.isFinite(savedAt) && savedAt > 0 ? savedAt : null,
        lastUsedAt: Number.isFinite(lastUsedAt) && lastUsedAt > 0 ? lastUsedAt : null,
      }
    } else {
      result[provider] = { savedAt: null, lastUsedAt: null }
    }
  })
  return result
}

function formatAgeDuration(ageMs) {
  const days = Math.max(0, Math.floor(ageMs / DAY_MS))
  if (days >= 60) {
    const months = Math.floor(days / 30)
    return `${months} ${months === 1 ? 'month' : 'months'}`
  }
  if (days >= 14) {
    const weeks = Math.floor(days / 7)
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`
  }
  if (days >= 1) {
    return `${days}d`
  }
  return 'today'
}

/**
 * Format an honest human-readable status label for a saved key's usage history.
 */
export function formatLastUsedLabel(meta, now = Date.now()) {
  if (!meta) return 'Never used'
  const lastUsedAt = Number(meta.lastUsedAt)
  if (Number.isFinite(lastUsedAt) && lastUsedAt > 0) {
    const age = formatAgeDuration(now - lastUsedAt)
    return age === 'today' ? 'Used today' : `Used ${age} ago`
  }
  const savedAt = Number(meta.savedAt)
  if (Number.isFinite(savedAt) && savedAt > 0) {
    const idleDays = Math.floor((now - savedAt) / DAY_MS)
    if (idleDays >= STALE_KEY_THRESHOLD_DAYS) {
      return `Never used (saved ${formatAgeDuration(now - savedAt)} ago)`
    }
  }
  return 'Never used'
}

/**
 * Return saved provider keys that have gone unused for at least `thresholdDays`
 * (default 60 days / ~2 months).
 */
export function getStaleGlobalKeys(thresholdDays = STALE_KEY_THRESHOLD_DAYS, now = Date.now()) {
  const keys = getGlobalKeys()
  const metaMap = getKeyUsageMetadata()
  const thresholdMs = thresholdDays * DAY_MS

  return Object.keys(KEYS)
    .filter((provider) => Boolean(keys[provider]?.trim()))
    .map((provider) => {
      const meta = metaMap[provider] || { savedAt: null, lastUsedAt: null }
      const referenceTs = meta.lastUsedAt ?? meta.savedAt
      if (!referenceTs) return null
      const idleMs = now - referenceTs
      if (idleMs < thresholdMs) return null
      return {
        provider,
        idleDays: Math.floor(idleMs / DAY_MS),
        lastUsedAt: meta.lastUsedAt,
        savedAt: meta.savedAt,
        statusLabel: meta.lastUsedAt
          ? `Unused for ${formatAgeDuration(idleMs)}`
          : `Never used (saved ${formatAgeDuration(idleMs)} ago)`,
      }
    })
    .filter(Boolean)
}

/**
 * Remove a single provider's saved key and its usage metadata.
 */
export function clearGlobalKey(provider) {
  if (provider === 'defaultProvider') {
    safeStorage(() => localStorage.removeItem(DEFAULT_PROVIDER_KEY))
    return
  }

  const storageKey = KEYS[provider]
  if (storageKey) {
    safeStorage(() => sessionStorage.removeItem(storageKey))
    safeStorage(() => localStorage.removeItem(storageKey))
    removeProviderMeta(provider)
  }

  if (safeStorage(() => localStorage.getItem(DEFAULT_PROVIDER_KEY)) === provider) {
    safeStorage(() => localStorage.removeItem(DEFAULT_PROVIDER_KEY))
  }
}

/**
 * Remove all key entries and metadata managed by this module.
 */
export function clearAllGlobalKeys() {
  Object.keys(KEYS).forEach((provider) => {
    const k = KEYS[provider]
    safeStorage(() => sessionStorage.removeItem(k))
    safeStorage(() => localStorage.removeItem(k))
    removeProviderMeta(provider)
  })
  safeStorage(() => localStorage.removeItem(DEFAULT_PROVIDER_KEY))
}

/**
 * Return an array of provider objects only for providers that have a saved key.
 * @returns {Array<{ id: string, label: string }>}
 */
export function getAvailableProviders() {
  const PROVIDER_LABELS = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    gemini: 'Google Gemini',
    openrouter: 'OpenRouter',
  }

  const keys = getGlobalKeys()
  return Object.entries(PROVIDER_LABELS)
    .filter(([id]) => keys[id] && keys[id].trim() !== '')
    .map(([id, label]) => ({ id, label }))
}
