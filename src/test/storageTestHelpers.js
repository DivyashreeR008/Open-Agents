import { DATA_STORES, loadRecordsSync } from '../lib/recordStore'

const KEY_TO_STORE = Object.fromEntries(
  Object.entries(DATA_STORES).map(([storeName, legacyKey]) => [legacyKey, storeName])
)

export function readStoredList(legacyKey) {
  const storeName = KEY_TO_STORE[legacyKey]
  if (!storeName) {
    const raw = localStorage.getItem(legacyKey)
    return raw ? JSON.parse(raw) : []
  }
  return loadRecordsSync(storeName).map((entry) => entry.value)
}

export function readStoredMap(legacyKey) {
  const storeName = KEY_TO_STORE[legacyKey]
  if (!storeName) {
    const raw = localStorage.getItem(legacyKey)
    return raw ? JSON.parse(raw) : {}
  }
  return Object.fromEntries(loadRecordsSync(storeName).map((entry) => [entry.id, entry.value]))
}

export function matchesStorageKey(actualKey, legacyKey) {
  return actualKey === legacyKey || actualKey.startsWith(`${legacyKey}:`)
}
