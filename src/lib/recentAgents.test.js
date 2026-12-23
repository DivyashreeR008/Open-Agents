import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  MAX_RECENT_AGENTS,
  RECENT_AGENTS_STORAGE_KEY,
  clearRecentAgents,
  readRecentAgentIds,
  recordRecentAgent,
  removeRecentAgent,
} from './recentAgents'

function stored() {
  return JSON.parse(localStorage.getItem(RECENT_AGENTS_STORAGE_KEY) || '[]')
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('recent agents trail', () => {
  it('records visits newest first and collapses repeats', () => {
    recordRecentAgent('alpha')
    recordRecentAgent('beta')
    recordRecentAgent('alpha')

    expect(readRecentAgentIds()).toEqual(['alpha', 'beta'])
    expect(stored()).toEqual(['alpha', 'beta'])
  })

  it('keeps the oldest visit until the larger cap is exceeded', () => {
    for (let index = 0; index < MAX_RECENT_AGENTS; index += 1) {
      recordRecentAgent(`agent-${index}`)
    }

    const ids = readRecentAgentIds()
    expect(ids).toHaveLength(MAX_RECENT_AGENTS)
    expect(ids[0]).toBe(`agent-${MAX_RECENT_AGENTS - 1}`)
    expect(ids).toContain('agent-0')

    recordRecentAgent('one-more')

    const capped = readRecentAgentIds()
    expect(capped).toHaveLength(MAX_RECENT_AGENTS)
    expect(capped[0]).toBe('one-more')
    expect(capped).not.toContain('agent-0')
  })

  it('ignores malformed, duplicate, blank, and non-string entries', () => {
    localStorage.setItem(
      RECENT_AGENTS_STORAGE_KEY,
      JSON.stringify(['alpha', 'alpha', '', '   ', 7, null, 'beta'])
    )
    expect(readRecentAgentIds()).toEqual(['alpha', 'beta'])

    localStorage.setItem(RECENT_AGENTS_STORAGE_KEY, '{not json')
    expect(readRecentAgentIds()).toEqual([])

    localStorage.setItem(RECENT_AGENTS_STORAGE_KEY, JSON.stringify({ ids: ['alpha'] }))
    expect(readRecentAgentIds()).toEqual([])
  })

  it('ignores empty ids without clearing the trail', () => {
    recordRecentAgent('alpha')

    expect(recordRecentAgent('')).toEqual(['alpha'])
    expect(recordRecentAgent(undefined)).toEqual(['alpha'])
    expect(stored()).toEqual(['alpha'])
  })

  it('removes a single visit and leaves the rest in order', () => {
    recordRecentAgent('alpha')
    recordRecentAgent('beta')
    recordRecentAgent('gamma')

    expect(removeRecentAgent('beta')).toEqual(['gamma', 'alpha'])
    expect(readRecentAgentIds()).toEqual(['gamma', 'alpha'])
  })

  it('clears the whole trail', () => {
    recordRecentAgent('alpha')
    recordRecentAgent('beta')

    expect(clearRecentAgents()).toEqual([])
    expect(readRecentAgentIds()).toEqual([])
    expect(stored()).toEqual([])
  })

  it('survives storage that refuses to be read or written', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(readRecentAgentIds()).toEqual([])
    expect(recordRecentAgent('alpha')).toEqual(['alpha'])
    expect(removeRecentAgent('alpha')).toEqual([])
    expect(clearRecentAgents()).toEqual([])
  })
})
