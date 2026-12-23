/**
 * Catalogue sorting helpers.
 *
 * Sort order lives in the URL and is applied after search/filter narrowing.
 * Usage is derived from local analytics events without writing to storage.
 */

export const ANALYTICS_STORAGE_KEY = 'oa_analytics'
export const DEFAULT_CATALOG_SORT = 'default'

export const CATALOG_SORT_OPTIONS = [
  { value: 'default', label: 'Default order' },
  { value: 'name', label: 'Name (A-Z)' },
  { value: 'recent', label: 'Newest first' },
  { value: 'usage', label: 'Most used' },
]

const VALID_SORTS = new Set(CATALOG_SORT_OPTIONS.map((option) => option.value))

export function normalizeCatalogSort(value) {
  return typeof value === 'string' && VALID_SORTS.has(value) ? value : DEFAULT_CATALOG_SORT
}

function agentName(agent) {
  return typeof agent?.name === 'string' ? agent.name : ''
}

function createdAtTime(agent) {
  const value = agent?.createdAt
  if (!value) return null
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? null : time
}

function compareNames(a, b) {
  return agentName(a).localeCompare(agentName(b), undefined, { sensitivity: 'base' })
}

function compareRecency(a, b) {
  const aTime = createdAtTime(a)
  const bTime = createdAtTime(b)
  if (aTime === null && bTime === null) return 0
  if (aTime === null) return 1
  if (bTime === null) return -1
  return bTime - aTime
}

/**
 * Read local usage counts from analytics events. Any missing, malformed, or
 * unavailable storage is treated as no recorded usage.
 */
export function readAgentUsageCounts() {
  try {
    const raw =
      typeof localStorage === 'undefined' ? null : localStorage.getItem(ANALYTICS_STORAGE_KEY)
    if (!raw) return {}
    const events = JSON.parse(raw)
    if (!Array.isArray(events)) return {}
    const counts = {}
    for (const event of events) {
      if (!event || typeof event !== 'object' || Array.isArray(event)) continue
      if (typeof event.agentId !== 'string' || !event.agentId) continue
      counts[event.agentId] = (counts[event.agentId] || 0) + 1
    }
    return counts
  } catch {
    return {}
  }
}

/**
 * Subscribe to changes that can affect usage ordering without writing to
 * storage: live analytics updates in this tab and storage events from others.
 */
export function subscribeToAgentUsageUpdates(listener) {
  if (typeof window === 'undefined' || typeof listener !== 'function') return () => {}
  const handleStorage = (event) => {
    if (event.key === null || event.key === ANALYTICS_STORAGE_KEY) listener()
  }
  window.addEventListener('oa_analytics_update', listener)
  window.addEventListener('storage', handleStorage)
  return () => {
    window.removeEventListener('oa_analytics_update', listener)
    window.removeEventListener('storage', handleStorage)
  }
}

/**
 * Return a new sorted list. The default sort keeps the catalogue's original
 * order; ties in every mode also preserve the original order.
 */
export function sortCatalogAgents(agents, sortBy = DEFAULT_CATALOG_SORT, usageCounts = {}) {
  if (!Array.isArray(agents)) return []
  const sort = normalizeCatalogSort(sortBy)
  if (sort === DEFAULT_CATALOG_SORT) return agents.slice()

  const indexed = agents.map((agent, order) => ({ agent, order }))
  const countFor = (agent) => {
    const count = usageCounts?.[agent?.id]
    return typeof count === 'number' && Number.isFinite(count) ? count : 0
  }

  indexed.sort((a, b) => {
    let result = 0
    if (sort === 'name') result = compareNames(a.agent, b.agent)
    else if (sort === 'recent') result = compareRecency(a.agent, b.agent)
    else if (sort === 'usage') result = countFor(b.agent) - countFor(a.agent)
    return result || a.order - b.order
  })

  return indexed.map(({ agent }) => agent)
}
