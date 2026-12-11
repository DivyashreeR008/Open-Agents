import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { streamAgent } from './llmAdapter'

// Network errors are retried, so the waits need fake timers.
beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('streamAgent network boundary', () => {
  it('retries a failed fetch, then reports the connection message', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    const pending = streamAgent({
      provider: 'openai',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test',
      systemPrompt: 'sys',
      userMessage: 'hi',
      onChunk: () => {},
    })
    const settled = pending.then(
      (value) => ({ value }),
      (error) => ({ error })
    )
    await vi.runAllTimersAsync()
    const { error } = await settled

    expect(error.message).toBe(
      "Couldn't reach the API. Check your internet connection and try again."
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
