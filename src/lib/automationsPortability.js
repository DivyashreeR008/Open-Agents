/**
 * Versioned, allowlist-based JSON export and import for scheduled automations.
 *
 * Mirrors workspaceExport.js conventions so backup files are readable, diffable,
 * and strictly exclude provider credentials and encrypted vault entries.
 */

import { ACTIVITY_EVENT } from './agentActivity'
import { VAULT_STORAGE_KEY } from './automationVault'
import { DEFAULT_MISSED_POLICY, MISSED_RUN_POLICIES, normalizeMissedPolicy } from './missedRuns'
import { persistBatch } from './recordStore'

export const AUTOMATIONS_EXPORT_APP = 'open-agents'
export const AUTOMATIONS_EXPORT_TYPE = 'automations-export'
export const AUTOMATIONS_EXPORT_VERSION = 1

export const SCHEDULE_DEFAULT_CRONS = Object.freeze({
  hourly: '0 * * * *',
  daily: '0 9 * * *',
  weekly: '0 9 * * 1',
})

export const VALID_SCHEDULES = Object.freeze(Object.keys(SCHEDULE_DEFAULT_CRONS))

const VALID_SCHEDULE_SET = new Set(VALID_SCHEDULES)
const VALID_MISSED_POLICY_VALUES = new Set(MISSED_RUN_POLICIES.map((p) => p.value))

const FORBIDDEN_SECRET_KEYS = new Set([
  VAULT_STORAGE_KEY.toLowerCase(),
  'apikey',
  'api_key',
  'plainkey',
  'secretkey',
  'secret_key',
  'privatekey',
  'private_key',
  'ciphertext',
  'encryptedkey',
  'vault',
  'credentials',
])

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const CRON_5_FIELD_RE = /^\S+\s+\S+\s+\S+\s+\S+\s+\S+$/

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isForbiddenSecretKey(key) {
  return FORBIDDEN_SECRET_KEYS.has(String(key).toLowerCase())
}

function sanitizeJsonValue(value, onStripSecret) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonValue(item, onStripSecret))
  if (isPlainObject(value)) {
    const clean = {}
    for (const [key, entry] of Object.entries(value)) {
      if (UNSAFE_OBJECT_KEYS.has(key)) continue
      if (isForbiddenSecretKey(key)) {
        onStripSecret?.()
        continue
      }
      if (entry !== undefined) {
        clean[key] = sanitizeJsonValue(entry, onStripSecret)
      }
    }
    return clean
  }
  return undefined
}

function sanitizeAutomationForExport(automation) {
  const clean = {
    id: automation.id,
    name: automation.name,
    agentId: automation.agentId ?? '',
    agentName: automation.agentName ?? '',
    category: automation.category || 'General',
    provider: automation.provider || 'openai',
    model: automation.model || '',
    schedule: automation.schedule || 'daily',
    cron:
      typeof automation.cron === 'string' && automation.cron.trim()
        ? automation.cron.trim()
        : SCHEDULE_DEFAULT_CRONS[automation.schedule] || SCHEDULE_DEFAULT_CRONS.daily,
    missedPolicy: normalizeMissedPolicy(automation.missedPolicy),
    enabled: Boolean(automation.enabled),
    inputs: isPlainObject(automation.inputs) ? sanitizeJsonValue(automation.inputs) : {},
    systemPrompt: typeof automation.systemPrompt === 'string' ? automation.systemPrompt : '',
    emailNotification: Boolean(automation.emailNotification),
    notificationEmail:
      typeof automation.notificationEmail === 'string' ? automation.notificationEmail : '',
  }
  return clean
}

/**
 * Build a versioned, secret-free export document from automation records.
 */
export function buildAutomationsExport(automations = [], { now = new Date() } = {}) {
  const exportDate = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date()
  const list = Array.isArray(automations) ? automations.filter(isPlainObject) : []
  const sanitized = list.map(sanitizeAutomationForExport)

  return {
    app: AUTOMATIONS_EXPORT_APP,
    type: AUTOMATIONS_EXPORT_TYPE,
    schemaVersion: AUTOMATIONS_EXPORT_VERSION,
    exportedAt: exportDate.toISOString(),
    count: sanitized.length,
    excluded: [VAULT_STORAGE_KEY, 'apiKey', 'ciphertext'],
    automations: sanitized,
  }
}

/** Stable, sortable filename: `open-agents-automations-2026-12-30.json`. */
export function automationsExportFilename(now = new Date()) {
  const date = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date()
  return `open-agents-automations-${date.toISOString().slice(0, 10)}.json`
}

/** Serialize an export document as pretty-printed JSON. */
export function serializeAutomationsExport(document) {
  return `${JSON.stringify(document, null, 2)}\n`
}

/**
 * Build and download the automations export JSON file.
 */
export function downloadAutomationsExport(automations, { now = new Date() } = {}) {
  const document = buildAutomationsExport(automations, { now })
  const content = serializeAutomationsExport(document)
  const filename = automationsExportFilename(now)

  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = window.document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)

  return { filename, document }
}

/**
 * Parse and strictly validate an automations export JSON string without
 * writing anything to browser storage.
 *
 * Returns `{ ok: false, errors }` for invalid files or
 * `{ ok: true, schemaVersion, exportedAt, toImport, skippedDuplicates, strippedSecretsCount }`.
 */
export function parseAndValidateAutomationsImport(rawText, existingAutomations = []) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, errors: ['The selected file is empty.'] }
  }

  let parsed
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, errors: ['The selected file is not valid JSON.'] }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, errors: ['Invalid export file: expected a JSON object at the root.'] }
  }

  const errors = []

  if (parsed.app !== undefined && parsed.app !== AUTOMATIONS_EXPORT_APP) {
    errors.push(
      `Unsupported app identifier "${String(parsed.app)}". Expected "${AUTOMATIONS_EXPORT_APP}".`
    )
  }

  if (parsed.type !== AUTOMATIONS_EXPORT_TYPE) {
    errors.push(
      `Invalid export type "${String(parsed.type ?? '')}". Expected "${AUTOMATIONS_EXPORT_TYPE}".`
    )
  }

  if (parsed.schemaVersion !== AUTOMATIONS_EXPORT_VERSION) {
    if (parsed.schemaVersion === undefined) {
      errors.push('Missing schemaVersion field.')
    } else if (
      typeof parsed.schemaVersion === 'number' &&
      parsed.schemaVersion > AUTOMATIONS_EXPORT_VERSION
    ) {
      errors.push(
        `Unsupported schema version ${parsed.schemaVersion}. Update Open Agents to import this file.`
      )
    } else {
      errors.push(
        `Unsupported schema version "${String(parsed.schemaVersion)}". Expected version ${AUTOMATIONS_EXPORT_VERSION}.`
      )
    }
  }

  if (!Array.isArray(parsed.automations)) {
    errors.push('Invalid export file: "automations" must be an array.')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  if (parsed.automations.length === 0) {
    return { ok: false, errors: ['The import file contains no automations.'] }
  }

  let strippedSecretsCount = 0
  const countStripped = () => {
    strippedSecretsCount += 1
  }

  for (const key of Object.keys(parsed)) {
    if (isForbiddenSecretKey(key)) {
      countStripped()
    }
  }

  const seenImportIds = new Set()
  const existingIds = new Set(
    (Array.isArray(existingAutomations) ? existingAutomations : [])
      .filter(isPlainObject)
      .map((item) => item.id)
      .filter((id) => typeof id === 'string' && id.length > 0)
  )

  const toImport = []
  const skippedDuplicates = []

  parsed.automations.forEach((raw, index) => {
    const label = `Automation #${index + 1}`
    const itemErrorStart = errors.length
    if (!isPlainObject(raw)) {
      errors.push(`${label} must be a JSON object.`)
      return
    }

    for (const key of Object.keys(raw)) {
      if (isForbiddenSecretKey(key)) {
        countStripped()
      }
    }

    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id) {
      errors.push(`${label} is missing a valid non-empty "id".`)
    } else if (UNSAFE_OBJECT_KEYS.has(id)) {
      errors.push(`${label} uses a reserved "id" value "${id}".`)
    } else if (seenImportIds.has(id)) {
      errors.push(`Duplicate id "${id}" found in import file.`)
    } else {
      seenImportIds.add(id)
    }

    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    if (!name) {
      errors.push(`${label} is missing a valid non-empty "name".`)
    }

    const agentName = typeof raw.agentName === 'string' ? raw.agentName.trim() : ''
    if (!agentName) {
      errors.push(`${label} is missing a valid non-empty "agentName".`)
    }

    if (!VALID_SCHEDULE_SET.has(raw.schedule)) {
      errors.push(
        `${label} has an invalid schedule "${String(raw.schedule ?? '')}". Allowed values: ${VALID_SCHEDULES.join(', ')}.`
      )
    }

    if (
      raw.agentId !== undefined &&
      raw.agentId !== null &&
      typeof raw.agentId !== 'string' &&
      typeof raw.agentId !== 'number'
    ) {
      errors.push(`${label} has invalid "agentId": expected a string or number.`)
    }

    if (raw.category !== undefined && raw.category !== null && typeof raw.category !== 'string') {
      errors.push(`${label} has invalid "category": expected a string.`)
    }

    if (raw.provider !== undefined && raw.provider !== null && typeof raw.provider !== 'string') {
      errors.push(`${label} has invalid "provider": expected a string.`)
    }

    if (raw.model !== undefined && raw.model !== null && typeof raw.model !== 'string') {
      errors.push(`${label} has invalid "model": expected a string.`)
    }

    let cron = SCHEDULE_DEFAULT_CRONS[raw.schedule] || SCHEDULE_DEFAULT_CRONS.daily
    if (raw.cron !== undefined && raw.cron !== null && raw.cron !== '') {
      if (typeof raw.cron !== 'string' || !CRON_5_FIELD_RE.test(raw.cron.trim())) {
        errors.push(`${label} has an invalid cron expression "${String(raw.cron)}".`)
      } else {
        cron = raw.cron.trim()
      }
    }

    let missedPolicy = DEFAULT_MISSED_POLICY
    if (raw.missedPolicy !== undefined && raw.missedPolicy !== null && raw.missedPolicy !== '') {
      if (
        typeof raw.missedPolicy !== 'string' ||
        !VALID_MISSED_POLICY_VALUES.has(raw.missedPolicy)
      ) {
        errors.push(
          `${label} has an invalid missedPolicy "${String(raw.missedPolicy)}". Allowed values: ${Array.from(VALID_MISSED_POLICY_VALUES).join(', ')}.`
        )
      } else {
        missedPolicy = raw.missedPolicy
      }
    }

    let inputs = {}
    if (raw.inputs !== undefined) {
      if (!isPlainObject(raw.inputs)) {
        errors.push(`${label} has invalid "inputs": expected an object.`)
      } else {
        inputs = sanitizeJsonValue(raw.inputs, countStripped)
      }
    }

    if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') {
      errors.push(`${label} has invalid "enabled": expected a boolean.`)
    }

    if (raw.emailNotification !== undefined && typeof raw.emailNotification !== 'boolean') {
      errors.push(`${label} has invalid "emailNotification": expected a boolean.`)
    }

    if (raw.notificationEmail !== undefined && typeof raw.notificationEmail !== 'string') {
      errors.push(`${label} has invalid "notificationEmail": expected a string.`)
    }

    if (raw.systemPrompt !== undefined && typeof raw.systemPrompt !== 'string') {
      errors.push(`${label} has invalid "systemPrompt": expected a string.`)
    }

    if (errors.length > itemErrorStart) return

    if (existingIds.has(id)) {
      skippedDuplicates.push({ id, name })
      return
    }

    // Force imported automations to start paused with no key and cleared run timestamps.
    toImport.push({
      id,
      name,
      agentId: raw.agentId !== undefined && raw.agentId !== null ? String(raw.agentId) : '',
      agentName,
      category:
        typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : 'General',
      provider:
        typeof raw.provider === 'string' && raw.provider.trim() ? raw.provider.trim() : 'openai',
      model: typeof raw.model === 'string' ? raw.model.trim() : '',
      schedule: raw.schedule,
      cron,
      missedPolicy,
      enabled: false,
      inputs,
      systemPrompt: typeof raw.systemPrompt === 'string' ? raw.systemPrompt : '',
      emailNotification: Boolean(raw.emailNotification),
      notificationEmail:
        typeof raw.notificationEmail === 'string' ? raw.notificationEmail.trim() : '',
      lastRunAt: null,
      nextRunAt: null,
      hasKey: false,
    })
  })

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    schemaVersion: parsed.schemaVersion,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    toImport,
    skippedDuplicates,
    strippedSecretsCount,
  }
}

/**
 * Commit validated imported automations to storage. Never touches the key vault
 * and always forces `enabled: false` and `hasKey: false`.
 */
export function commitAutomationsImport(itemsToImport = [], { now = Date.now() } = {}) {
  const puts = itemsToImport.filter(isPlainObject).map((item) => {
    const safeRecord = {
      ...sanitizeAutomationForExport(item),
      enabled: false,
      hasKey: false,
      createdAt: now,
      lastRunAt: null,
      nextRunAt: null,
    }
    return [safeRecord.id, safeRecord]
  })

  if (puts.length === 0) {
    return { ok: true, importedCount: 0 }
  }

  const writeResult = persistBatch('automations', { puts })
  if (writeResult && writeResult.ok === false) {
    return {
      ok: false,
      importedCount: 0,
      reason: writeResult.reason || 'storage',
      error: writeResult.error,
    }
  }

  window.dispatchEvent(new Event(ACTIVITY_EVENT))
  return { ok: true, importedCount: puts.length }
}
