import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getGlobalKeys, getKeyStorageStatus, saveGlobalKeys } from './globalKeys'
import { simulateQuotaExceeded } from '../test/storageFailures'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

describe('globalKeys storage write failures', () => {
  it('reports failed provider writes instead of claiming they were stored', () => {
    simulateQuotaExceeded()

    const outcome = saveGlobalKeys({
      openai: 'sk-openai',
      anthropic: 'sk-ant',
      defaultProvider: 'openai',
    })

    expect(outcome.stored).toEqual([])
    expect(outcome.skipped).toEqual([])
    expect(outcome.failed).toEqual(['openai', 'anthropic'])
    expect(outcome.defaultProviderFailed).toBe(true)
    expect(getGlobalKeys()).toMatchObject({
      openai: '',
      anthropic: '',
      defaultProvider: '',
    })
  })

  it('keeps successful keys and reports only the provider whose write failed', () => {
    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (this === sessionStorage && key === 'OpenAgents_anthropic_key') {
        throw new Error('QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    })

    const outcome = saveGlobalKeys({
      openai: 'sk-openai',
      anthropic: 'sk-ant',
      defaultProvider: 'openai',
    })

    expect(outcome.stored).toEqual(['openai'])
    expect(outcome.failed).toEqual(['anthropic'])
    expect(outcome.defaultProviderFailed).toBe(false)
    expect(getGlobalKeys()).toMatchObject({
      openai: 'sk-openai',
      anthropic: '',
      defaultProvider: 'openai',
    })
  })

  it('detects when storage probes cannot write', () => {
    simulateQuotaExceeded()

    expect(getKeyStorageStatus()).toEqual({
      sessionAvailable: false,
      localAvailable: false,
    })
  })

  it('detects missing storage globals cleanly', () => {
    vi.stubGlobal('localStorage', undefined)

    expect(getKeyStorageStatus()).toEqual({
      sessionAvailable: true,
      localAvailable: false,
    })

    vi.unstubAllGlobals()
  })

  it('enforces the exact sessionStorage and localStorage key layout for every provider', () => {
    saveGlobalKeys({
      openai: 'sk-openai',
      anthropic: 'sk-ant',
      gemini: 'AIza-gem',
      openrouter: 'sk-or-route',
      defaultProvider: 'gemini',
    })

    expect(JSON.parse(sessionStorage.getItem('OpenAgents_openai_key')).key).toBe('sk-openai')
    expect(JSON.parse(sessionStorage.getItem('OpenAgents_anthropic_key')).key).toBe('sk-ant')
    expect(JSON.parse(sessionStorage.getItem('OpenAgents_gemini_key')).key).toBe('AIza-gem')
    expect(JSON.parse(sessionStorage.getItem('OpenAgents_openrouter_key')).key).toBe('sk-or-route')

    expect(localStorage.getItem('OpenAgents_openai_key')).toBeNull()
    expect(localStorage.getItem('OpenAgents_anthropic_key')).toBeNull()
    expect(localStorage.getItem('OpenAgents_gemini_key')).toBeNull()
    expect(localStorage.getItem('OpenAgents_openrouter_key')).toBeNull()
    expect(localStorage.getItem('OpenAgents_default_provider')).toBe('gemini')
  })
})
