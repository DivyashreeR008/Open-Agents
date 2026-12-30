import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ANALYTICS_STORAGE_KEY,
  DEFAULT_CATALOG_SORT,
  normalizeCatalogSort,
  readAgentUsageCounts,
  sortCatalogAgents,
  subscribeToAgentUsageUpdates,
} from './catalogSort'

const agents = [
  { id: 'beta', name: 'beta helper', createdAt: '2026-01-10' },
  { id: 'alpha', name: 'Alpha helper', createdAt: '2026-03-01' },
  { id: 'undated', name: 'Charlie helper' },
  { id: 'dated', name: 'delta helper', createdAt: 'not-a-date' },
  { id: 'old', name: 'Echo helper', createdAt: '2025-12-01' },
]

describe('catalogue sorting helper', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  it('validates sort values and falls back to the default order', () => {
    expect(normalizeCatalogSort('name')).toBe('name')
    expect(normalizeCatalogSort('recent')).toBe('recent')
    expect(normalizeCatalogSort('usage')).toBe('usage')
    expect(normalizeCatalogSort('bogus')).toBe(DEFAULT_CATALOG_SORT)
    expect(normalizeCatalogSort(null)).toBe(DEFAULT_CATALOG_SORT)
    expect(sortCatalogAgents(agents, 'bogus').map((agent) => agent.id)).toEqual(
      agents.map((agent) => agent.id)
    )
  })

  it('sorts by name case-insensitively with stable ties', () => {
    const list = [
      { id: 'b2', name: 'alpha Two' },
      { id: 'c', name: 'Beta' },
      { id: 'b1', name: 'Alpha One' },
    ]
    expect(sortCatalogAgents(list, 'name').map((agent) => agent.id)).toEqual(['b1', 'b2', 'c'])
  })

  it('sorts by recency descending and puts missing or invalid dates last', () => {
    expect(sortCatalogAgents(agents, 'recent').map((agent) => agent.id)).toEqual([
      'alpha',
      'beta',
      'old',
      'undated',
      'dated',
    ])
  })

  it('sorts by usage counts descending and preserves order for ties and missing counts', () => {
    const counts = { beta: 3, dated: 5, alpha: 3 }
    expect(sortCatalogAgents(agents, 'usage', counts).map((agent) => agent.id)).toEqual([
      'dated',
      'beta',
      'alpha',
      'undated',
      'old',
    ])
    expect(sortCatalogAgents(agents, 'usage').map((agent) => agent.id)).toEqual(
      agents.map((agent) => agent.id)
    )
  })

  it('does not mutate the input list', () => {
    const input = agents.slice()
    const sorted = sortCatalogAgents(input, 'name')
    expect(sorted).not.toBe(input)
    expect(input).toEqual(agents)
  })

  it('reads valid analytics events and ignores malformed data', () => {
    localStorage.setItem(
      ANALYTICS_STORAGE_KEY,
      JSON.stringify([
        { agentId: 'alpha' },
        { agentId: 'alpha' },
        { agentId: 'beta' },
        { agentId: 42 },
        null,
        [],
      ])
    )
    expect(readAgentUsageCounts()).toEqual({ alpha: 2, beta: 1 })

    localStorage.setItem(ANALYTICS_STORAGE_KEY, '{not json')
    expect(readAgentUsageCounts()).toEqual({})

    localStorage.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify({ agentId: 'alpha' }))
    expect(readAgentUsageCounts()).toEqual({})
  })

  it('subscribes to analytics updates and analytics storage changes only', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToAgentUsageUpdates(listener)

    window.dispatchEvent(new Event('oa_analytics_update'))
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }))
    window.dispatchEvent(new StorageEvent('storage', { key: ANALYTICS_STORAGE_KEY }))
    window.dispatchEvent(new StorageEvent('storage', { key: null }))

    expect(listener).toHaveBeenCalledTimes(3)
    unsubscribe()
    window.dispatchEvent(new Event('oa_analytics_update'))
    expect(listener).toHaveBeenCalledTimes(3)
  })
})
