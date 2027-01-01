/**
 * Validate, preview, and restore a workspace export JSON document produced by
 * `workspaceExport.js`.
 *
 * Security invariants:
 * - Only keys listed in `WORKSPACE_SECTIONS` are ever accepted or cleared.
 * - Keys in `WORKSPACE_EXCLUDED_STORES` (provider API keys and the encrypted
 *   automation vault) are never written or removed by an import.
 * - Parsing is pure and never mutates storage.
 */

import {
  WORKSPACE_EXPORT_APP,
  WORKSPACE_EXPORT_VERSION,
  WORKSPACE_EXCLUDED_STORES,
  WORKSPACE_SECTIONS,
} from './workspaceExport'

/** Upper bound to reject accidental huge files before parsing (10 MB). */
export const MAX_WORKSPACE_IMPORT_BYTES = 10 * 1024 * 1024

const EXCLUDED_KEY_SET = new Set(WORKSPACE_EXCLUDED_STORES)
const SECTION_BY_ID = new Map(WORKSPACE_SECTIONS.map((section) => [section.id, section]))
const KNOWN_KEYS_BY_SECTION = new Map(
  WORKSPACE_SECTIONS.map((section) => [section.id, new Set(section.keys)])
)

/** All known workspace storage keys across every section. */
export const ALL_WORKSPACE_KEYS = WORKSPACE_SECTIONS.flatMap((section) => section.keys)

/**
 * Preference keys that the app stores as plain strings (or numeric strings)
 * rather than JSON-encoded objects/arrays.
 */
const RAW_STRING_KEYS = new Set([
  'oa_theme',
  'OpenAgents_default_provider',
  'OpenAgents_banner_dismissed',
  'oa_missed_runs_banner_dismissed_at',
  'OpenAgents_battle_execution_mode',
])

/** Arrays of primitive string IDs. */
const ID_ARRAY_KEYS = new Set(['oa_favorites', 'recentAgents'])

/** Arrays of record objects, deduplicated by `id` when present. */
const RECORD_ARRAY_KEYS = new Set([
  'oa_agent_collections',
  'OpenAgents_history',
  'oa_prompt_history',
  'oa_automations_v2',
  'oa_automation_runs_v2',
  'oa_automation_email_logs_v2',
  'oa_scheduled_jobs',
  'oa_scheduler_results',
  'oa_marketplace_listings',
  'oa_marketplace_drafts',
  'oa_execution_traces',
  'open-agents-workflows',
  'oa_analytics',
])

/** Plain object maps merged shallowly (incoming wins on key collision). */
const OBJECT_MAP_KEYS = new Set([
  'oa_marketplace_votes',
  'oa_ratings',
  'oa_rating_votes',
  'oa_run_rating_votes',
  'oa_session_spend',
])

const fail = (error) => ({ ok: false, error })

function getStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function readStoredValue(storage, key) {
  if (!storage) return { present: false, value: null }
  let raw
  try {
    raw = storage.getItem(key)
  } catch {
    return { present: false, value: null }
  }
  if (raw === null) return { present: false, value: null }
  try {
    return { present: true, value: JSON.parse(raw) }
  } catch {
    return { present: true, value: raw }
  }
}

function countEntries(value) {
  if (Array.isArray(value)) return value.length
  if (isPlainObject(value)) return Object.keys(value).length
  if (value === null || value === undefined) return 0
  return 1
}

function serializeForStorage(key, value) {
  if (RAW_STRING_KEYS.has(key)) {
    if (typeof value === 'string') return value
    if (typeof value === 'number' || typeof value === 'boolean') return String(value)
    return JSON.stringify(value)
  }
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function mergeArrayById(existing, incoming) {
  const existingArr = Array.isArray(existing) ? existing : []
  const incomingArr = Array.isArray(incoming) ? incoming : []

  const incomingIds = new Set()
  const result = []

  // Incoming records come first so newer/restored copies win on `id`.
  for (const item of incomingArr) {
    if (isPlainObject(item) && item.id !== undefined && item.id !== null) {
      const id = String(item.id)
      if (incomingIds.has(id)) continue
      incomingIds.add(id)
    }
    result.push(item)
  }

  for (const item of existingArr) {
    if (isPlainObject(item) && item.id !== undefined && item.id !== null) {
      if (incomingIds.has(String(item.id))) continue
    }
    result.push(item)
  }

  return result
}

function mergeKeyValue(key, existingPresent, existingValue, incomingValue) {
  if (!existingPresent) return incomingValue

  if (ID_ARRAY_KEYS.has(key)) {
    const existingArr = Array.isArray(existingValue) ? existingValue : []
    const incomingArr = Array.isArray(incomingValue) ? incomingValue : []
    return [...new Set([...incomingArr, ...existingArr])]
  }

  if (RECORD_ARRAY_KEYS.has(key)) {
    if (Array.isArray(incomingValue)) {
      return mergeArrayById(existingValue, incomingValue)
    }
    return incomingValue
  }

  if (OBJECT_MAP_KEYS.has(key)) {
    if (isPlainObject(existingValue) && isPlainObject(incomingValue)) {
      return { ...existingValue, ...incomingValue }
    }
    return incomingValue
  }

  // Preferences and any other scalar keys: incoming value wins.
  return incomingValue
}

/**
 * Parse and validate a workspace export file without mutating storage.
 *
 * @param {string} text raw JSON text from the export file
 * @param {{ storage?: Storage | null }} [options]
 */
export function parseWorkspaceImport(text, { storage = getStorage() } = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return fail('The file is empty.')
  }

  const byteLength =
    typeof TextEncoder === 'undefined' ? text.length : new TextEncoder().encode(text).length
  if (byteLength > MAX_WORKSPACE_IMPORT_BYTES) {
    return fail('The file is too large to be a workspace export.')
  }

  let doc
  try {
    doc = JSON.parse(text)
  } catch {
    return fail('The file is not valid JSON.')
  }

  if (!isPlainObject(doc)) {
    return fail('This is not an Open Agents workspace export file.')
  }
  if (doc.app !== WORKSPACE_EXPORT_APP) {
    return fail('This is not an Open Agents workspace export file.')
  }
  if (doc.schemaVersion !== WORKSPACE_EXPORT_VERSION) {
    return fail(`Unsupported workspace export version: ${String(doc.schemaVersion).slice(0, 20)}.`)
  }
  if (!isPlainObject(doc.data)) {
    return fail('The file has no workspace data.')
  }

  const sections = []
  const skippedKeys = []
  const entries = {}
  let totalIncomingEntries = 0
  let totalExistingEntries = 0

  for (const [sectionId, sectionValue] of Object.entries(doc.data)) {
    const sectionDef = SECTION_BY_ID.get(sectionId)
    const allowedKeys = KNOWN_KEYS_BY_SECTION.get(sectionId)

    if (!sectionDef || !allowedKeys) {
      skippedKeys.push(sectionId)
      continue
    }
    if (!isPlainObject(sectionValue)) {
      return fail(`Section "${sectionId}" has invalid data.`)
    }

    const sectionKeys = []
    let sectionIncoming = 0
    let sectionExisting = 0

    for (const [key, value] of Object.entries(sectionValue)) {
      if (EXCLUDED_KEY_SET.has(key) || !allowedKeys.has(key)) {
        skippedKeys.push(key)
        continue
      }

      const existing = readStoredValue(storage, key)
      const incomingCount = countEntries(value)
      const existingCount = existing.present ? countEntries(existing.value) : 0

      entries[key] = value
      sectionKeys.push({ key, incomingCount, existingCount })
      sectionIncoming += incomingCount
      sectionExisting += existingCount
    }

    if (sectionKeys.length === 0) continue

    sections.push({
      id: sectionDef.id,
      label: sectionDef.label,
      keys: sectionKeys,
      incomingEntries: sectionIncoming,
      existingEntries: sectionExisting,
    })
    totalIncomingEntries += sectionIncoming
    totalExistingEntries += sectionExisting
  }

  if (Object.keys(entries).length === 0) {
    return fail('The file does not contain any supported workspace data to restore.')
  }

  return {
    ok: true,
    app: doc.app,
    schemaVersion: doc.schemaVersion,
    exportedAt: typeof doc.exportedAt === 'string' ? doc.exportedAt : null,
    sections,
    entries,
    skippedKeys,
    totalIncomingEntries,
    totalExistingEntries,
  }
}

/**
 * Apply a parsed workspace import to storage.
 *
 * @param {ReturnType<typeof parseWorkspaceImport>} parsed
 * @param {{ mode?: 'merge' | 'replace', storage?: Storage | null }} [options]
 */
export function applyWorkspaceImport(parsed, { mode = 'merge', storage = getStorage() } = {}) {
  if (!parsed || !parsed.ok || !isPlainObject(parsed.entries)) {
    return {
      ok: false,
      error: 'No valid workspace data is ready to restore.',
      restoredKeys: [],
      removedKeys: [],
      failedKeys: [],
      skippedKeys: [],
    }
  }

  if (mode !== 'merge' && mode !== 'replace') {
    return {
      ok: false,
      error: `Unsupported restore mode: ${String(mode)}.`,
      restoredKeys: [],
      removedKeys: [],
      failedKeys: [],
      skippedKeys: [...(parsed.skippedKeys ?? [])],
    }
  }

  if (!storage) {
    return {
      ok: false,
      error: 'Browser storage is unavailable. Allow site data and try again.',
      restoredKeys: [],
      removedKeys: [],
      failedKeys: Object.keys(parsed.entries),
      skippedKeys: [...(parsed.skippedKeys ?? [])],
    }
  }

  const allowedSet = new Set(ALL_WORKSPACE_KEYS)
  const restoredKeys = []
  const removedKeys = []
  const failedKeys = []
  const skippedKeys = [...(parsed.skippedKeys ?? [])]

  if (mode === 'replace') {
    const snapshot = new Map()
    for (const key of ALL_WORKSPACE_KEYS) {
      if (EXCLUDED_KEY_SET.has(key)) continue
      try {
        snapshot.set(key, storage.getItem(key))
      } catch {
        return {
          ok: false,
          error: 'Could not snapshot existing workspace data before replacing it.',
          restoredKeys: [],
          removedKeys: [],
          failedKeys: [key],
          skippedKeys,
          rolledBack: false,
          rollbackFailedKeys: [],
        }
      }
    }

    for (const key of ALL_WORKSPACE_KEYS) {
      if (EXCLUDED_KEY_SET.has(key)) continue
      if (Object.prototype.hasOwnProperty.call(parsed.entries, key)) continue
      try {
        if (snapshot.get(key) !== null) {
          storage.removeItem(key)
          removedKeys.push(key)
        }
      } catch {
        failedKeys.push(key)
      }
    }

    if (failedKeys.length === 0) {
      for (const [key, incomingValue] of Object.entries(parsed.entries)) {
        if (EXCLUDED_KEY_SET.has(key) || !allowedSet.has(key)) {
          skippedKeys.push(key)
          continue
        }
        try {
          storage.setItem(key, serializeForStorage(key, incomingValue))
          restoredKeys.push(key)
        } catch {
          failedKeys.push(key)
          break
        }
      }
    }

    if (failedKeys.length > 0) {
      const rollbackFailedKeys = []
      const keysToRevert = new Set([...removedKeys, ...restoredKeys])
      for (const key of keysToRevert) {
        if (EXCLUDED_KEY_SET.has(key)) continue
        try {
          const prev = snapshot.get(key)
          if (prev === null || prev === undefined) {
            storage.removeItem(key)
          } else {
            storage.setItem(key, prev)
          }
        } catch {
          rollbackFailedKeys.push(key)
        }
      }

      const rolledBack = rollbackFailedKeys.length === 0
      return {
        ok: false,
        partial: !rolledBack,
        mode,
        rolledBack,
        rollbackFailedKeys,
        error: rolledBack
          ? 'Could not replace workspace data; existing data was restored.'
          : 'Could not replace workspace data, and rollback was incomplete. Some keys may need manual review.',
        restoredKeys: [],
        removedKeys: [],
        failedKeys,
        skippedKeys,
      }
    }
  } else {
    for (const [key, incomingValue] of Object.entries(parsed.entries)) {
      if (EXCLUDED_KEY_SET.has(key) || !allowedSet.has(key)) {
        skippedKeys.push(key)
        continue
      }

      const existing = readStoredValue(storage, key)
      const nextValue = mergeKeyValue(key, existing.present, existing.value, incomingValue)

      try {
        storage.setItem(key, serializeForStorage(key, nextValue))
        restoredKeys.push(key)
      } catch {
        failedKeys.push(key)
      }
    }
  }

  if (restoredKeys.length > 0 || removedKeys.length > 0) {
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new Event('storage'))
      }
    } catch {
      // Ignore synthetic event errors in non-browser environments.
    }
  }

  if (failedKeys.length > 0 && restoredKeys.length === 0) {
    return {
      ok: false,
      error: 'Could not restore workspace data because browser storage is unavailable or full.',
      restoredKeys,
      removedKeys,
      failedKeys,
      skippedKeys,
    }
  }

  return {
    ok: true,
    partial: failedKeys.length > 0,
    mode,
    restoredKeys,
    removedKeys,
    failedKeys,
    skippedKeys,
  }
}
