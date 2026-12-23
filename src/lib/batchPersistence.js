import { stripCredentialFields } from './secretPolicy'

export const BATCH_STATE_VERSION = 1
export const BATCH_STORAGE_PREFIX = 'oa_batch_state_v1_'
export const MAX_PERSISTED_BATCH_ITEMS = 25
export const MAX_PERSISTED_OUTPUT_CHARS = 20000

const MAX_PERSISTED_ERROR_CHARS = 2000
const VALID_STATUSES = new Set(['waiting', 'running', 'done', 'failed', 'cancelled'])
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const OUTPUT_TRUNCATION_SUFFIX = '\n\n[Output truncated in saved batch to fit local storage.]'

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function truncate(value, limit) {
  if (typeof value !== 'string') return undefined
  if (value.length <= limit) return value
  return `${value.slice(0, limit)}${OUTPUT_TRUNCATION_SUFFIX}`
}

function sanitizeFixedInputs(value) {
  if (!isPlainObject(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter(([key, entry]) => {
      if (!key || BLOCKED_KEYS.has(key)) return false
      if (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean') {
        return true
      }
      return Array.isArray(entry) && entry.every((item) => typeof item === 'string')
    })
  )
}

function sanitizeItems(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((item) => typeof item === 'string' && item.length > 0)
    .slice(0, MAX_PERSISTED_BATCH_ITEMS)
}

function sanitizeResult(value) {
  if (!isPlainObject(value)) return null
  if (typeof value.input !== 'string') return null
  if (!VALID_STATUSES.has(value.status)) return null

  const result = { input: value.input, status: value.status }
  if (typeof value.output === 'string' && value.output.length > 0) {
    result.output = truncate(value.output, MAX_PERSISTED_OUTPUT_CHARS)
  }
  if (typeof value.error === 'string' && value.error.length > 0) {
    result.error = truncate(value.error, MAX_PERSISTED_ERROR_CHARS)
  }
  return result
}

function sanitizeResults(value) {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_PERSISTED_BATCH_ITEMS).map(sanitizeResult).filter(Boolean)
}

export function batchStorageKey(agentId) {
  if (typeof agentId !== 'string' || !agentId.trim()) return null
  return `${BATCH_STORAGE_PREFIX}${encodeURIComponent(agentId.trim())}`
}

/**
 * Validate and normalize a persisted batch record. Returns null for corrupt,
 * malformed, wrong-version, or wrong-agent records instead of throwing.
 */
export function normalizeBatchState(value, agentId) {
  if (!isPlainObject(value)) return null
  if (value.version !== BATCH_STATE_VERSION) return null
  if (typeof agentId !== 'string' || !agentId.trim() || value.agentId !== agentId) return null

  const batchFieldId = typeof value.batchFieldId === 'string' ? value.batchFieldId : ''
  const rawPaste = typeof value.rawPaste === 'string' ? value.rawPaste : ''
  const fixedInputs = sanitizeFixedInputs(value.fixedInputs)
  const results = sanitizeResults(value.results)
  let items = sanitizeItems(value.items)
  if (items.length === 0 && results.length > 0) {
    items = results.map((result) => result.input).slice(0, MAX_PERSISTED_BATCH_ITEMS)
  }

  return {
    version: BATCH_STATE_VERSION,
    agentId,
    savedAt: Number.isFinite(value.savedAt) ? value.savedAt : 0,
    batchFieldId,
    rawPaste,
    fixedInputs,
    items,
    results,
  }
}

export function loadBatchState(agentId) {
  const key = batchStorageKey(agentId)
  if (!key) return null
  try {
    const saved = localStorage.getItem(key)
    if (!saved) return null
    return normalizeBatchState(JSON.parse(saved), agentId)
  } catch {
    return null
  }
}

function hasPersistableContent(state) {
  return (
    Boolean(state.rawPaste.trim() || state.items.length > 0 || state.results.length > 0) ||
    Object.keys(state.fixedInputs).length > 0
  )
}

export function saveBatchState(agentId, state) {
  const key = batchStorageKey(agentId)
  if (!key) return { ok: false, cleared: false }

  const normalized = normalizeBatchState(
    {
      ...state,
      version: BATCH_STATE_VERSION,
      agentId,
      savedAt: Date.now(),
    },
    agentId
  )
  if (!normalized) return { ok: false, cleared: false }

  const payload = stripCredentialFields(normalized)

  if (!hasPersistableContent(payload)) {
    try {
      localStorage.removeItem(key)
      return { ok: true, cleared: true }
    } catch (error) {
      console.error('Error clearing batch state from localStorage:', error)
      return { ok: false, cleared: false, error }
    }
  }

  try {
    localStorage.setItem(key, JSON.stringify(payload))
    return { ok: true, cleared: false }
  } catch (error) {
    console.error('Error saving batch state to localStorage:', error)
    return { ok: false, cleared: false, error }
  }
}

export function clearBatchState(agentId) {
  const key = batchStorageKey(agentId)
  if (!key) return false
  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
