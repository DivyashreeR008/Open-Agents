/**
 * Write every workspace dataset that lives in this browser to one portable
 * JSON file.
 *
 * The export is deliberately readable: datasets are grouped by area, stored
 * values keep their JSON shape, and the file records the app, the schema
 * version, and when it was produced. Secrets are never part of it — provider
 * keys and the encrypted automation vault stay in the browser.
 */

export const WORKSPACE_EXPORT_APP = 'open-agents'
export const WORKSPACE_EXPORT_VERSION = 1

/**
 * The datasets that make up a workspace. Keep this list in step with the
 * storage keys the app writes; a key that is not listed here is not exported.
 */
export const WORKSPACE_SECTIONS = [
  { id: 'favorites', label: 'Favorite agents', keys: ['oa_favorites'] },
  { id: 'collections', label: 'Collections', keys: ['oa_agent_collections'] },
  { id: 'recentAgents', label: 'Recently opened agents', keys: ['recentAgents'] },
  { id: 'runHistory', label: 'Run history', keys: ['OpenAgents_history'] },
  { id: 'promptHistory', label: 'Prompt history', keys: ['oa_prompt_history'] },
  {
    id: 'automations',
    label: 'Automations and scheduled jobs',
    keys: [
      'oa_automations_v2',
      'oa_automation_runs_v2',
      'oa_automation_email_logs_v2',
      'oa_scheduled_jobs',
      'oa_scheduler_results',
    ],
  },
  {
    id: 'marketplace',
    label: 'Marketplace activity',
    keys: [
      'oa_marketplace_listings',
      'oa_marketplace_drafts',
      'oa_marketplace_votes',
      'oa_marketplace_reports',
    ],
  },
  {
    id: 'ratings',
    label: 'Ratings',
    keys: ['oa_ratings', 'oa_rating_votes', 'oa_run_rating_votes'],
  },
  {
    id: 'analytics',
    label: 'Analytics and spend',
    keys: ['oa_analytics', 'oa_session_spend', 'oa_execution_traces'],
  },
  { id: 'battles', label: 'Saved battles', keys: ['oa_battle_results'] },
  {
    id: 'preferences',
    label: 'Preferences',
    keys: [
      'oa_theme',
      'OpenAgents_default_provider',
      'OpenAgents_banner_dismissed',
      'oa_missed_runs_banner_dismissed_at',
      'OpenAgents_battle_execution_mode',
    ],
  },
  { id: 'workflows', label: 'Workflows', keys: ['open-agents-workflows'] },
]

/** Secret stores that are excluded from every export, by design. */
export const WORKSPACE_EXCLUDED_STORES = [
  'oa_encrypted_vault_v2',
  'OpenAgents_openai_key',
  'OpenAgents_anthropic_key',
  'OpenAgents_gemini_key',
  'OpenAgents_openrouter_key',
]

export const WORKSPACE_EXPORT_NOTES = [
  'Provider API keys and the encrypted automation vault are never exported.',
  'Data lives in this browser only; importing the file is a separate feature.',
  'Values keep the JSON shape the app stores, so the file can be inspected and diffed.',
]

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const PER_RECORD_MAP_KEYS = new Set(['oa_marketplace_reports'])

function getStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function parseStoredValue(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    // Keep unparseable values verbatim rather than dropping user data.
    return raw
  }
}

function readPerRecordMap(storage, key) {
  if (!PER_RECORD_MAP_KEYS.has(key)) return { present: false, value: null }
  if (typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return { present: false, value: null }
  }

  const prefix = `${key}:`
  const entries = {}
  let found = false

  try {
    for (let i = 0; i < storage.length; i += 1) {
      const entryKey = storage.key(i)
      if (typeof entryKey !== 'string' || !entryKey.startsWith(prefix)) continue
      const id = entryKey.slice(prefix.length)
      if (!id || BLOCKED_KEYS.has(id)) continue
      const raw = storage.getItem(entryKey)
      if (raw === null) continue
      entries[id] = parseStoredValue(raw)
      found = true
    }
  } catch {
    return { present: false, value: null }
  }

  return found ? { present: true, value: entries } : { present: false, value: null }
}

function readValue(storage, key) {
  let raw
  try {
    raw = storage.getItem(key)
  } catch {
    return { present: false, value: null }
  }
  if (raw === null) return readPerRecordMap(storage, key)

  return { present: true, value: parseStoredValue(raw) }
}

function countEntries(value) {
  if (Array.isArray(value)) return value.length
  if (value && typeof value === 'object') return Object.keys(value).length
  return null
}

/**
 * Read the workspace into an export document. Missing datasets are omitted
 * rather than written as null, so the file shows what actually existed.
 *
 * @param {{ storage?: Storage | null, now?: Date }} [options]
 */
export function collectWorkspaceExport({ storage = getStorage(), now = new Date() } = {}) {
  const data = {}
  const summary = []
  let totalEntries = 0

  for (const section of WORKSPACE_SECTIONS) {
    const sectionData = {}
    let sectionEntries = 0

    for (const key of section.keys) {
      if (!storage) break
      const { present, value } = readValue(storage, key)
      if (!present) continue
      sectionData[key] = value
      sectionEntries += countEntries(value) ?? 0
    }

    if (Object.keys(sectionData).length === 0) continue

    data[section.id] = sectionData
    summary.push({ id: section.id, label: section.label, entries: sectionEntries })
    totalEntries += sectionEntries
  }

  return {
    app: WORKSPACE_EXPORT_APP,
    schemaVersion: WORKSPACE_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    totalEntries,
    summary,
    data,
    excluded: [...WORKSPACE_EXCLUDED_STORES],
    notes: [...WORKSPACE_EXPORT_NOTES],
  }
}

/** Stable, sortable filename: `open-agents-workspace-2026-12-16.json`. */
export function workspaceExportFilename(now = new Date()) {
  const date = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date()
  return `open-agents-workspace-${date.toISOString().slice(0, 10)}.json`
}

/** Serialize an export document as the exact text written to disk. */
export function serializeWorkspaceExport(document) {
  return `${JSON.stringify(document, null, 2)}\n`
}

/**
 * Build the export and download it as a single file. Returns the filename and
 * the document so the caller can report what was written.
 */
export function downloadWorkspaceExport({ now = new Date() } = {}) {
  const document = collectWorkspaceExport({ now })
  const content = serializeWorkspaceExport(document)
  const filename = workspaceExportFilename(now)

  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = window.document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)

  return { filename, document }
}
