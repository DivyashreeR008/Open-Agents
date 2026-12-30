import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PROMPT_HISTORY_STORAGE_KEY, usePromptHistory } from './usePromptHistory'

const STORAGE_KEY = PROMPT_HISTORY_STORAGE_KEY

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

describe('usePromptHistory privacy controls', () => {
  it('stores a redacted copy when redactSecrets is enabled and keeps the original otherwise', () => {
    const { result } = renderHook(() => usePromptHistory())

    act(() => {
      result.current.savePrompt({
        text: 'Use sk-proj-1234567890abcdefghij for the release notes',
        agentId: 'writer',
        agentName: 'Writer',
        redactSecrets: true,
      })
    })

    expect(result.current.prompts[0]).toMatchObject({
      text: 'Use [REDACTED] for the release notes',
      redacted: true,
      agentId: 'writer',
      agentName: 'Writer',
    })
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain('1234567890abcdefghij')

    act(() => {
      result.current.savePrompt({
        text: 'Email user@example.com as entered',
        agentName: 'Writer',
      })
    })

    expect(result.current.prompts[0]).toMatchObject({
      text: 'Email user@example.com as entered',
      agentName: 'Writer',
    })
    expect(result.current.prompts[0]).not.toHaveProperty('redacted')
  })

  it('does not duplicate a recent prompt after redaction', () => {
    const { result } = renderHook(() => usePromptHistory())

    act(() => {
      result.current.savePrompt({
        text: 'Email user@example.com about the release',
        redactSecrets: true,
      })
      result.current.savePrompt({
        text: 'Email someone-else@example.com about the release',
        redactSecrets: true,
      })
    })

    expect(result.current.prompts).toHaveLength(1)
    expect(result.current.prompts[0].text).toBe('Email [REDACTED_EMAIL] about the release')
  })

  it('redacts an already saved prompt in place and reports missing or clean entries safely', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          id: 'p1',
          text: 'Use password=hunter2secret for this task',
          favorite: true,
          createdAt: 2,
        },
        { id: 'p2', text: 'Clean prompt', favorite: false, createdAt: 1 },
      ])
    )
    const { result } = renderHook(() => usePromptHistory())

    let updated
    act(() => {
      updated = result.current.redactPrompt('p1')
    })

    expect(updated).toMatchObject({
      id: 'p1',
      text: 'Use password=[REDACTED] for this task',
      favorite: true,
      redacted: true,
    })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))[0].text).toBe(
      'Use password=[REDACTED] for this task'
    )

    act(() => {
      updated = result.current.redactPrompt('p2')
    })
    expect(updated).toMatchObject({ id: 'p2', text: 'Clean prompt' })
    expect(updated).not.toHaveProperty('redacted')

    act(() => {
      updated = result.current.redactPrompt('missing')
    })
    expect(updated).toBeNull()
  })

  it('removes all saved prompts including favorites only through clearAllPrompts', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { id: 'favorite', text: 'Favorite', favorite: true, createdAt: 2 },
        { id: 'regular', text: 'Regular', favorite: false, createdAt: 1 },
      ])
    )
    const { result } = renderHook(() => usePromptHistory())

    act(() => result.current.clearHistory())
    expect(result.current.prompts.map((prompt) => prompt.id)).toEqual(['favorite'])

    act(() => result.current.clearAllPrompts())
    expect(result.current.prompts).toEqual([])
    expect(result.current.favorites).toEqual([])
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual([])
  })
})
