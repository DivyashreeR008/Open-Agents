/**
 * recently-viewed agents trail.
 *
 * Opening an agent records its id here so the catalogue can offer a way back.
 * The trail is intentionally small and readable: the newest visit is first,
 * ids are unique, and older visits fall off only once the cap is reached.
 * Storage is optional — a blocked or full localStorage must not break the
 * catalogue.
 */

export const RECENT_AGENTS_STORAGE_KEY = 'recentAgents'
export const MAX_RECENT_AGENTS = 20
export const RECENT_AGENTS_PREVIEW_LIMIT = 6
export const RECENT_AGENTS_RETENTION_NOTE = `The ${MAX_RECENT_AGENTS} most recently opened agents are kept in this browser. Clearing site data resets the list.`

function getStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function sanitizeIds(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const ids = []
  for (const id of value) {
    if (typeof id !== 'string') continue
    const trimmed = id.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    ids.push(trimmed)
    if (ids.length >= MAX_RECENT_AGENTS) break
  }
  return ids
}

function writeIds(ids) {
  const storage = getStorage()
  if (!storage) return ids
  try {
    storage.setItem(RECENT_AGENTS_STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // The trail is a convenience; failing to persist it must stay silent.
  }
  return ids
}

/** Read the trail, newest first, ignoring malformed or duplicate entries. */
export function readRecentAgentIds() {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(RECENT_AGENTS_STORAGE_KEY)
    if (!raw) return []
    return sanitizeIds(JSON.parse(raw))
  } catch {
    return []
  }
}

/**
 * Record a visit. The id moves to the front, duplicates collapse, and the
 * oldest visit leaves only when the trail is longer than the cap.
 */
export function recordRecentAgent(id) {
  if (typeof id !== 'string' || !id.trim()) return readRecentAgentIds()
  const trimmed = id.trim()
  const current = readRecentAgentIds()
  const next = [trimmed, ...current.filter((entry) => entry !== trimmed)].slice(
    0,
    MAX_RECENT_AGENTS
  )
  return writeIds(next)
}

/** Remove a single visit from the trail. */
export function removeRecentAgent(id) {
  const next = readRecentAgentIds().filter((entry) => entry !== id)
  return writeIds(next)
}

/** Remove every visit from the trail. */
export function clearRecentAgents() {
  return writeIds([])
}
