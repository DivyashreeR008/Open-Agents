/**
 * recordStore.js — Per-record persistence engine backed by IndexedDB with a
 * per-record localStorage fallback when IndexedDB is unavailable.
 *
 * Every mutation (put, remove, batch) operates only on the changed record(s)
 * inside an atomic unit, so work performed relates to what changed rather than
 * re-serializing the entire dataset, and failures apply or do not apply as units.
 */

export const DATA_DB_NAME = 'open-agents-data'
export const DATA_DB_VERSION = 1

export const DATA_STORES = Object.freeze({
  history: 'OpenAgents_history',
  analytics: 'oa_analytics',
  scheduled_jobs: 'oa_scheduled_jobs',
  scheduler_results: 'oa_scheduler_results',
  automations: 'oa_automations_v2',
  automation_runs: 'oa_automation_runs_v2',
  automation_email_logs: 'oa_automation_email_logs_v2',
  automation_run_locks: 'oa_automation_run_locks_v2',
  prompt_history: 'oa_prompt_history',
  execution_traces: 'oa_execution_traces',
  collections: 'oa_agent_collections',
  workflows: 'open-agents-workflows',
  marketplace_listings: 'oa_marketplace_listings',
  marketplace_drafts: 'oa_marketplace_drafts',
  marketplace_votes: 'oa_marketplace_votes',
  marketplace_reports: 'oa_marketplace_reports',
  ratings: 'oa_ratings',
  rating_votes: 'oa_rating_votes',
  run_rating_votes: 'oa_run_rating_votes',
})

const STORE_NAMES = Object.keys(DATA_STORES)

let cachedIdb = null
let cachedDbPromise = null

export function isQuotaError(error) {
  return (
    error?.name === 'QuotaExceededError' ||
    error?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    error?.code === 22 ||
    error?.code === 1014
  )
}

export function hasIndexedDB() {
  return typeof globalThis !== 'undefined' && Boolean(globalThis.indexedDB)
}

function getLegacyKey(storeName) {
  const key = DATA_STORES[storeName]
  if (!key) throw new Error(`Unknown data store: ${storeName}`)
  return key
}

export function getRecordPrefix(storeName) {
  return `${getLegacyKey(storeName)}:`
}

function getLocalStorage() {
  try {
    return typeof globalThis !== 'undefined' ? (globalThis.localStorage ?? null) : null
  } catch {
    return null
  }
}

/**
 * Opens (or returns the cached) IndexedDB database for application datasets.
 * Returns null if IndexedDB is unavailable or fails to open.
 */
export function openDataDb() {
  if (!hasIndexedDB()) return Promise.resolve(null)

  const idb = globalThis.indexedDB
  if (cachedDbPromise && cachedIdb === idb) {
    return cachedDbPromise
  }

  cachedIdb = idb
  cachedDbPromise = new Promise((resolve) => {
    try {
      const request = idb.open(DATA_DB_NAME, DATA_DB_VERSION)

      request.onupgradeneeded = () => {
        const db = request.result
        for (const name of STORE_NAMES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name)
          }
        }
      }

      request.onsuccess = () => {
        const db = request.result
        db.onclose = () => {
          if (cachedIdb === idb) {
            cachedDbPromise = null
          }
        }
        resolve(db)
      }

      request.onerror = () => {
        if (cachedIdb === idb) {
          cachedDbPromise = null
        }
        resolve(null)
      }
    } catch {
      cachedDbPromise = null
      resolve(null)
    }
  })

  return cachedDbPromise
}

function parseLegacyEntries(raw, getId) {
  const parsed = JSON.parse(raw)
  const entries = []

  if (Array.isArray(parsed)) {
    for (let i = 0; i < parsed.length; i += 1) {
      const item = parsed[i]
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const id = getId ? getId(item, i) : item.id
      if (typeof id === 'string' && id) {
        entries.push([id, item])
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    for (const [key, value] of Object.entries(parsed)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
      entries.push([key, value])
    }
  }

  return entries
}

/**
 * Synchronously reads all records for a store from per-record localStorage keys
 * (and any unmigrated legacy monolithic key).
 */
export function loadRecordsSync(storeName, { getId, onLegacyParseError } = {}) {
  const storage = getLocalStorage()
  if (!storage) return []

  const legacyKey = getLegacyKey(storeName)
  const prefix = `${legacyKey}:`
  const byId = new Map()

  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (typeof key !== 'string' || !key.startsWith(prefix)) continue
      const id = key.slice(prefix.length)
      if (!id) continue
      const raw = storage.getItem(key)
      if (raw === null) continue
      try {
        byId.set(id, JSON.parse(raw))
      } catch {
        // Ignore individual corrupt record without losing the rest of the store.
      }
    }
  } catch {
    return []
  }

  // Backward-compatible read of legacy monolithic key if present.
  try {
    const legacyRaw = storage.getItem(legacyKey)
    if (legacyRaw !== null) {
      try {
        const legacyEntries = parseLegacyEntries(legacyRaw, getId)
        for (const [id, value] of legacyEntries) {
          if (!byId.has(id)) {
            byId.set(id, value)
          }
        }
      } catch (error) {
        if (onLegacyParseError) {
          onLegacyParseError(error)
        }
      }
    }
  } catch {
    // Ignore blocked storage.
  }

  return Array.from(byId.entries()).map(([id, value]) => ({ id, value }))
}

/**
 * Migrates a legacy monolithic localStorage key into per-record localStorage keys
 * if present, then removes the legacy key.
 */
function migrateLegacyToPerRecordSync(storage, storeName, getId) {
  const legacyKey = getLegacyKey(storeName)
  let legacyRaw = null
  try {
    legacyRaw = storage.getItem(legacyKey)
  } catch {
    return
  }
  if (legacyRaw === null) return

  let entries
  try {
    entries = parseLegacyEntries(legacyRaw, getId)
  } catch {
    return
  }

  const prefix = `${legacyKey}:`
  for (const [id, value] of entries) {
    const recordKey = `${prefix}${id}`
    if (storage.getItem(recordKey) === null) {
      storage.setItem(recordKey, JSON.stringify(value))
    }
  }
  storage.removeItem(legacyKey)
}

/**
 * Applies a batch of puts and deletes atomically in per-record localStorage.
 * If any write fails, all changes made in this batch are rolled back so failures
 * apply or do not apply as a unit.
 */
export function applyBatchSync(storeName, { puts = [], deletes = [] } = {}, { getId } = {}) {
  const storage = getLocalStorage()
  if (!storage) {
    return { ok: false, error: new Error('Storage unavailable'), reason: 'storage' }
  }

  const prefix = getRecordPrefix(storeName)
  const rollback = []

  try {
    migrateLegacyToPerRecordSync(storage, storeName, getId)

    for (const [id, value] of puts) {
      const key = `${prefix}${id}`
      const prev = storage.getItem(key)
      rollback.push([key, prev])
      storage.setItem(key, JSON.stringify(value))
    }

    for (const id of deletes) {
      const key = `${prefix}${id}`
      const prev = storage.getItem(key)
      rollback.push([key, prev])
      storage.removeItem(key)
    }

    return { ok: true }
  } catch (error) {
    for (let i = rollback.length - 1; i >= 0; i -= 1) {
      const [key, prev] = rollback[i]
      try {
        if (prev === null) {
          storage.removeItem(key)
        } else {
          storage.setItem(key, prev)
        }
      } catch {
        // Best-effort rollback.
      }
    }
    return {
      ok: false,
      error,
      reason: isQuotaError(error) ? 'quota' : 'storage',
    }
  }
}

export function clearStoreSync(storeName) {
  const storage = getLocalStorage()
  if (!storage) return { ok: false, error: new Error('Storage unavailable'), reason: 'storage' }

  const legacyKey = getLegacyKey(storeName)
  const prefix = `${legacyKey}:`

  try {
    const keysToRemove = []
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (typeof key === 'string' && (key === legacyKey || key.startsWith(prefix))) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key)
    }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error,
      reason: isQuotaError(error) ? 'quota' : 'storage',
    }
  }
}

/**
 * Applies a batch of puts and deletes in a single atomic IndexedDB transaction.
 */
export async function applyBatchAsync(storeName, { puts = [], deletes = [] } = {}) {
  const db = await openDataDb()
  if (!db) {
    return applyBatchSync(storeName, { puts, deletes })
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite')
      const store = tx.objectStore(storeName)

      for (const [id, value] of puts) {
        store.put(value, id)
      }
      for (const id of deletes) {
        store.delete(id)
      }

      tx.oncomplete = () => resolve({ ok: true })
      tx.onerror = () => {
        const error = tx.error || new Error('IndexedDB transaction failed')
        resolve({
          ok: false,
          error,
          reason: isQuotaError(error) ? 'quota' : 'storage',
        })
      }
      tx.onabort = () => {
        const error = tx.error || new Error('IndexedDB transaction aborted')
        resolve({
          ok: false,
          error,
          reason: isQuotaError(error) ? 'quota' : 'storage',
        })
      }
    } catch (error) {
      resolve({
        ok: false,
        error,
        reason: isQuotaError(error) ? 'quota' : 'storage',
      })
    }
  })
}

export async function clearStoreAsync(storeName) {
  const db = await openDataDb()
  if (!db) {
    return clearStoreSync(storeName)
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite')
      tx.objectStore(storeName).clear()
      tx.oncomplete = () => resolve({ ok: true })
      tx.onerror = () =>
        resolve({
          ok: false,
          error: tx.error || new Error('IndexedDB clear failed'),
          reason: 'storage',
        })
      tx.onabort = () =>
        resolve({
          ok: false,
          error: tx.error || new Error('IndexedDB clear aborted'),
          reason: 'storage',
        })
    } catch (error) {
      resolve({ ok: false, error, reason: 'storage' })
    }
  })
}

/**
 * Hydrates all records from IndexedDB, migrating any legacy localStorage entries
 * (monolithic or per-record) into IndexedDB once and removing the legacy copies.
 */
export async function hydrateStore(storeName, { getId } = {}) {
  const db = await openDataDb()
  if (!db) {
    return loadRecordsSync(storeName, { getId })
  }

  const legacyEntries = loadRecordsSync(storeName, { getId })

  const idbRecords = await new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly')
      const store = tx.objectStore(storeName)
      const items = []
      const req = store.openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (cursor) {
          items.push({ id: String(cursor.key), value: cursor.value })
          cursor.continue()
        } else {
          resolve(items)
        }
      }
      req.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })

  if (legacyEntries.length > 0) {
    const existingIds = new Set(idbRecords.map((r) => r.id))
    const toMigrate = legacyEntries
      .filter((entry) => !existingIds.has(entry.id))
      .map((entry) => [entry.id, entry.value])

    if (toMigrate.length > 0) {
      const migrated = await applyBatchAsync(storeName, { puts: toMigrate })
      if (migrated.ok) {
        clearStoreSync(storeName)
        return [...idbRecords, ...toMigrate.map(([id, value]) => ({ id, value }))]
      }
    } else {
      clearStoreSync(storeName)
    }
  }

  return idbRecords
}

/**
 * Convenience helper for persisting a single-record change: uses IndexedDB
 * asynchronously when available, or per-record localStorage synchronously when
 * IndexedDB is absent.
 */
export function persistBatch(storeName, batch, options = {}) {
  if (hasIndexedDB()) {
    const promise = applyBatchAsync(storeName, batch)
    if (options.onError) {
      promise.then((res) => {
        if (!res.ok) options.onError(res)
      })
    }
    return { ok: true, pending: promise }
  }
  return applyBatchSync(storeName, batch, options)
}

export function clearPersistedStore(storeName) {
  if (hasIndexedDB()) {
    return { ok: true, pending: clearStoreAsync(storeName) }
  }
  return clearStoreSync(storeName)
}
