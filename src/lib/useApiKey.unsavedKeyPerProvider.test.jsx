import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveGlobalKeys } from './globalKeys'
import { useApiKey } from './useApiKey'

const OPENAI_KEY = 'sk-typed-openai-key'
const ANTHROPIC_KEY = 'sk-ant-typed-anthropic-key'
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000

function storedValues() {
  const values = []
  for (const storage of [sessionStorage, localStorage]) {
    for (let index = 0; index < storage.length; index += 1) {
      values.push(storage.getItem(storage.key(index)))
    }
  }
  return values.join('\n')
}

function switchAwayAndBack(result, away, back) {
  act(() => result.current.setProvider(away))
  act(() => result.current.setProvider(back))
}

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
  sessionStorage.clear()
})

describe('useApiKey keeps an unsaved key per provider', () => {
  it('restores a typed key after switching to another provider and back', () => {
    const { result } = renderHook(() => useApiKey())
    act(() => result.current.setApiKey(OPENAI_KEY))

    act(() => result.current.setProvider('gemini'))
    expect(result.current.apiKey).toBe('')

    act(() => result.current.setProvider('openai'))
    expect(result.current.apiKey).toBe(OPENAI_KEY)
    expect(result.current.saveForSession).toBe(false)
  })

  it('keeps a separate typed key for each provider', () => {
    const { result } = renderHook(() => useApiKey())
    act(() => result.current.setApiKey(OPENAI_KEY))
    act(() => result.current.setProvider('anthropic'))
    act(() => result.current.setApiKey(ANTHROPIC_KEY))

    act(() => result.current.setProvider('openai'))
    expect(result.current.apiKey).toBe(OPENAI_KEY)

    act(() => result.current.setProvider('anthropic'))
    expect(result.current.apiKey).toBe(ANTHROPIC_KEY)
  })

  it('keeps a typed key that has a format warning', () => {
    const { result } = renderHook(() => useApiKey())
    act(() => result.current.setApiKey(ANTHROPIC_KEY))
    expect(result.current.keyError).not.toBe('')

    switchAwayAndBack(result, 'gemini', 'openai')

    expect(result.current.apiKey).toBe(ANTHROPIC_KEY)
    expect(result.current.keyError).not.toBe('')
  })

  it('never writes a typed but unsaved key to browser storage', () => {
    const { result } = renderHook(() => useApiKey())
    act(() => result.current.setApiKey(OPENAI_KEY))
    act(() => result.current.setProvider('anthropic'))
    act(() => result.current.setApiKey(ANTHROPIC_KEY))
    act(() => result.current.setProvider('openai'))

    expect(storedValues()).not.toContain(OPENAI_KEY)
    expect(storedValues()).not.toContain(ANTHROPIC_KEY)
  })

  it('prefers the typed key over the saved global key, and returns to it after a clear', () => {
    saveGlobalKeys({ openai: 'sk-global-openai' })
    const { result } = renderHook(() => useApiKey())
    expect(result.current.apiKey).toBe('sk-global-openai')

    act(() => result.current.setApiKey(OPENAI_KEY))
    switchAwayAndBack(result, 'gemini', 'openai')
    expect(result.current.apiKey).toBe(OPENAI_KEY)

    act(() => result.current.setApiKey(''))
    switchAwayAndBack(result, 'gemini', 'openai')
    expect(result.current.apiKey).toBe('sk-global-openai')
  })

  it('keeps the key in memory when saving for the session is turned off', () => {
    const { result } = renderHook(() => useApiKey())
    act(() => result.current.setApiKey(OPENAI_KEY))
    act(() => result.current.setSaveForSession(true))
    expect(sessionStorage.getItem('oa_apikey_openai')).toContain(OPENAI_KEY)

    act(() => result.current.setSaveForSession(false))
    expect(sessionStorage.getItem('oa_apikey_openai')).toBeNull()

    switchAwayAndBack(result, 'gemini', 'openai')
    expect(result.current.apiKey).toBe(OPENAI_KEY)
    expect(result.current.saveForSession).toBe(false)
    expect(storedValues()).not.toContain(OPENAI_KEY)
  })

  it('does not bring back a session key from memory after it expires', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_770_000_000_000)
    const { result } = renderHook(() => useApiKey())
    act(() => result.current.setApiKey(OPENAI_KEY))
    act(() => result.current.setSaveForSession(true))

    act(() => result.current.setProvider('gemini'))
    vi.setSystemTime(Date.now() + EIGHT_HOURS_MS + 1)
    act(() => result.current.setProvider('openai'))

    expect(result.current.apiKey).toBe('')
    expect(result.current.saveForSession).toBe(false)
    expect(result.current.sessionExpired).toBe(true)
  })
})
