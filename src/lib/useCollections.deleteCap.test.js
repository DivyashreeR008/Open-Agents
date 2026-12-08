import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import {
  COLLECTIONS_STORAGE_KEY,
  DEFAULT_COLLECTION_ID,
  MAX_AGENTS_PER_COLLECTION,
  loadCollections,
  useCollections,
} from './useCollections'

const ids = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`)

function seed(collections) {
  const now = new Date().toISOString()
  localStorage.setItem(
    COLLECTIONS_STORAGE_KEY,
    JSON.stringify(
      collections.map((c) => ({ createdAt: now, updatedAt: now, isDefault: false, ...c }))
    )
  )
}

const storedDefault = () => loadCollections().find((c) => c.id === DEFAULT_COLLECTION_ID)

function deleteWith(id) {
  const hook = renderHook(() => useCollections())
  let result
  act(() => {
    result = hook.result.current.deleteCollection(id)
  })
  return { hook, result }
}

describe('deleting a collection when the default list is already full', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('keeps every agent of the deleted collection plus the existing default list', () => {
    seed([
      { id: DEFAULT_COLLECTION_ID, name: 'All Agents', isDefault: true, agentIds: ids('d', 15) },
      { id: 'c1', name: 'Reads', agentIds: ids('r', 10) },
    ])

    const { result } = deleteWith('c1')

    expect(result.ok).toBe(true)
    expect(result.saved).toBe(true)
    expect(storedDefault().agentIds).toEqual([...ids('d', 15), ...ids('r', 10)])
  })

  it('reports what is stored: the returned collections match a fresh load', () => {
    seed([
      { id: DEFAULT_COLLECTION_ID, name: 'All Agents', isDefault: true, agentIds: ids('d', 14) },
      { id: 'c1', name: 'Reads', agentIds: ids('r', 15) },
    ])

    const { result, hook } = deleteWith('c1')

    expect(result.collections).toEqual(loadCollections())
    expect(hook.result.current.collections).toEqual(loadCollections())
    expect(storedDefault().agentIds).toHaveLength(29)
  })

  it('is stable across later reads and writes (nothing is clamped the next time)', () => {
    seed([
      { id: DEFAULT_COLLECTION_ID, name: 'All Agents', isDefault: true, agentIds: ids('d', 15) },
      { id: 'c1', name: 'Reads', agentIds: ids('r', 15) },
      { id: 'c2', name: 'Work', agentIds: ids('w', 3) },
    ])

    deleteWith('c1')
    // Another mutation re-normalizes everything it loads.
    const { hook } = deleteWith('c2')

    expect(hook.result.current.collections.map((c) => c.id)).toEqual([DEFAULT_COLLECTION_ID])
    expect(storedDefault().agentIds).toHaveLength(15 + 15 + 3)
  })

  it('does not duplicate an agent that is already in the default list', () => {
    seed([
      { id: DEFAULT_COLLECTION_ID, name: 'All Agents', isDefault: true, agentIds: ['a1', 'a2'] },
      { id: 'c1', name: 'Reads', agentIds: ['a2', 'a3'] },
    ])

    deleteWith('c1')

    expect(storedDefault().agentIds).toEqual(['a1', 'a2', 'a3'])
  })
})

describe('the per-collection cap still holds for custom collections', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('still trims a custom collection that was stored above the cap', () => {
    seed([
      { id: DEFAULT_COLLECTION_ID, name: 'All Agents', isDefault: true, agentIds: [] },
      { id: 'c1', name: 'Reads', agentIds: ids('r', MAX_AGENTS_PER_COLLECTION + 5) },
    ])

    const c1 = loadCollections().find((c) => c.id === 'c1')
    expect(c1.agentIds).toHaveLength(MAX_AGENTS_PER_COLLECTION)
  })

  it('still refuses to add an agent to a full custom collection', () => {
    seed([
      { id: DEFAULT_COLLECTION_ID, name: 'All Agents', isDefault: true, agentIds: [] },
      { id: 'c1', name: 'Reads', agentIds: ids('r', MAX_AGENTS_PER_COLLECTION) },
    ])
    const hook = renderHook(() => useCollections())
    let result
    act(() => {
      result = hook.result.current.addAgentToCollection('c1', 'extra')
    })
    expect(result.ok).toBe(false)
    expect(loadCollections().find((c) => c.id === 'c1').agentIds).toHaveLength(
      MAX_AGENTS_PER_COLLECTION
    )
  })
})
