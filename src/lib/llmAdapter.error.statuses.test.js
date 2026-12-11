import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runAgent } from './llmAdapter'

const args = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  apiKey: 'sk-test',
  systemPrompt: 'sys',
  userMessage: 'hi',
}

// Server errors are retried, so the waits need fake timers.
beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('provider status messages', () => {
  it('maps server and permission statuses without losing the provider detail', async () => {
    const cases = [
      [403, 'Access forbidden'],
      [500, 'The API server encountered an error'],
      [502, 'Bad gateway'],
      [503, 'The API service is temporarily unavailable'],
    ]

    for (const [status, expected] of cases) {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status,
          headers: new Headers(),
          json: async () => ({ error: { message: `detail for ${status}` } }),
        })
      )

      const pending = runAgent(args)
      const settled = pending.then(
        (value) => ({ value }),
        (error) => ({ error })
      )
      await vi.runAllTimersAsync()
      const { error } = await settled
      expect(error.message).toMatch(new RegExp(`${expected}[\\s\\S]*detail for ${status}`))
    }
  })

  it('falls back to a configured-status message when the error body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 418,
        headers: new Headers(),
        json: async () => {
          throw new SyntaxError('not json')
        },
      })
    )

    await expect(runAgent(args)).rejects.toThrow(
      'API returned status 418. Please check your configuration.'
    )
  })
})
