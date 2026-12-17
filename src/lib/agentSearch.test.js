import { describe, expect, it } from 'vitest'
import { buildSearchIndex, catalogueUrl, matchesFilters, pickPreviewAgents } from './agentSearch'

const agents = [
  { id: 'a', name: 'Alpha', category: 'Design' },
  { id: 'b', name: 'Beta', category: 'Design', provider: 'openai', model: 'gpt-4o' },
  { id: 'c', name: 'Gamma', category: 'Sales' },
]

describe('agentSearch', () => {
  it('treats a missing provider as any and matches provider and model text', () => {
    const index = buildSearchIndex(agents)
    const ids = (filters) =>
      agents.filter((agent) => matchesFilters(agent, filters, index)).map((agent) => agent.id)

    expect(ids({ provider: 'any' })).toEqual(['a', 'c'])
    expect(ids({ query: ' GPT-4O ' })).toEqual(['b'])
    expect(ids({ query: 'a', category: 'Sales' })).toEqual(['c'])
  })

  it('builds the query string the catalogue reads', () => {
    expect(catalogueUrl()).toBe('/agents')
    expect(catalogueUrl({ query: ' tests ', category: 'Data Science' })).toBe(
      '/agents?q=tests&category=Data+Science'
    )
  })

  it('previews the largest categories first and moves on each day', () => {
    const day = 24 * 60 * 60 * 1000
    expect(pickPreviewAgents(agents, 2, 0).map((agent) => agent.id)).toEqual(['a', 'c'])
    expect(pickPreviewAgents(agents, 1, day).map((agent) => agent.id)).toEqual(['b'])
    expect(pickPreviewAgents([], 3)).toEqual([])
  })
})
