import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getGlobalKeys } from './globalKeys'

const SESSION_KEY = 'OpenAgents_openai_key'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T08:00:00.000Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('legacy session key expiry', () => {
  it('wraps a plaintext session value with the standard expiry on first read', () => {
    sessionStorage.setItem(SESSION_KEY, 'legacy-plaintext-key')

    expect(getGlobalKeys().openai).toBe('legacy-plaintext-key')
    expect(JSON.parse(sessionStorage.getItem(SESSION_KEY))).toMatchObject({
      key: 'legacy-plaintext-key',
      expiresAt: Date.now() + 8 * 60 * 60 * 1000,
    })
  })

  it('removes the migrated legacy value when the expiry passes', () => {
    sessionStorage.setItem(SESSION_KEY, 'legacy-plaintext-key')
    getGlobalKeys()

    vi.advanceTimersByTime(8 * 60 * 60 * 1000 + 1)

    expect(getGlobalKeys().openai).toBe('')
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('does not wrap a whitespace-only legacy session value as a live credential', async () => {
    const { getAvailableProviders } = await import('./globalKeys')
    sessionStorage.setItem(SESSION_KEY, '   ')

    expect(getGlobalKeys().openai).toBe('   ')
    expect(sessionStorage.getItem(SESSION_KEY)).toBe('   ')
    expect(getAvailableProviders()).toEqual([])
  })

  it('deletes an empty legacy localStorage value without creating a session entry', () => {
    localStorage.setItem(SESSION_KEY, '')

    expect(getGlobalKeys().openai).toBe('')
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('removes legacy localStorage entries when clearing one key or all keys', async () => {
    const { clearGlobalKey, clearAllGlobalKeys } = await import('./globalKeys')
    localStorage.setItem('OpenAgents_openai_key', 'legacy-openai')
    localStorage.setItem('OpenAgents_anthropic_key', 'legacy-anthropic')
    localStorage.setItem('OpenAgents_default_provider', 'anthropic')

    clearGlobalKey('openai')
    expect(localStorage.getItem('OpenAgents_openai_key')).toBeNull()
    expect(localStorage.getItem('OpenAgents_anthropic_key')).toBe('legacy-anthropic')

    clearAllGlobalKeys()
    expect(localStorage.getItem('OpenAgents_anthropic_key')).toBeNull()
    expect(localStorage.getItem('OpenAgents_default_provider')).toBeNull()
    expect(sessionStorage.getItem('OpenAgents_openai_key')).toBeNull()
    expect(sessionStorage.getItem('OpenAgents_anthropic_key')).toBeNull()
  })
})
