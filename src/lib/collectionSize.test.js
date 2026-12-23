import { describe, expect, it } from 'vitest'
import { getCollectionSize } from './collectionSize'

describe('getCollectionSize', () => {
  const agents = [
    { id: 'a1', name: 'One' },
    { id: 'a2', name: 'Two' },
  ]

  it('counts stored ids separately from the ids that resolve to agents', () => {
    const size = getCollectionSize({ agentIds: ['a1', 'gone', 'a2'] }, agents)

    expect(size.storedCount).toBe(3)
    expect(size.runnableCount).toBe(2)
    expect(size.unavailableCount).toBe(1)
    expect(size.unavailableIds).toEqual(['gone'])
    expect(size.runnableAgents.map((agent) => agent.name)).toEqual(['One', 'Two'])
  })

  it('keeps duplicate stored ids in the canonical stored count', () => {
    const size = getCollectionSize({ agentIds: ['a1', 'a1', 'gone'] }, agents)

    expect(size.storedCount).toBe(3)
    expect(size.runnableCount).toBe(2)
    expect(size.unavailableCount).toBe(1)
  })

  it('accepts a map of agents', () => {
    const size = getCollectionSize(
      { agentIds: ['a2', 'missing'] },
      new Map(agents.map((agent) => [agent.id, agent]))
    )

    expect(size.runnableAgents).toEqual([agents[1]])
    expect(size.unavailableIds).toEqual(['missing'])
  })

  it('handles missing or malformed collections and agent lists', () => {
    expect(getCollectionSize(null, agents)).toMatchObject({
      storedCount: 0,
      runnableCount: 0,
      unavailableCount: 0,
    })
    expect(getCollectionSize({ agentIds: ['a1'] }, [null, { name: 'No id' }])).toMatchObject({
      storedCount: 1,
      runnableCount: 0,
      unavailableCount: 1,
      unavailableIds: ['a1'],
    })
  })
})
