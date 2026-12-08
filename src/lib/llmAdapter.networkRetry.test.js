import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runAgent, streamAgent } from './llmAdapter'

const args = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  apiKey: 'sk-test',
  systemPrompt: 'sys',
  userMessage: 'hi',
}

const okBody = { choices: [{ message: { content: 'answer' } }], usage: { total_tokens: 3 } }

const ok = () => ({ ok: true, status: 200, headers: new Headers(), json: async () => okBody })
const dropped = () => new TypeError('Failed to fetch')

const settle = (promise) =>
  promise.then(
    (value) => ({ value }),
    (error) => ({ error })
  )

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('retrying a request that never reached the provider', () => {
  it.each(['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.'])(
    'retries after "%s" and returns the answer',
    async (message) => {
      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(new TypeError(message))
        .mockResolvedValueOnce(ok())
      vi.stubGlobal('fetch', fetchMock)

      const outcome = settle(runAgent(args))
      await vi.advanceTimersByTimeAsync(999)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)

      expect((await outcome).value.content).toBe('answer')
      expect(fetchMock).toHaveBeenCalledTimes(2)
    }
  )

  it('backs off 1s then 2s, gives up after three attempts and reports an unreachable API', async () => {
    const fetchMock = vi.fn().mockRejectedValue(dropped())
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1999)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    const { error } = await outcome

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(error.message).toContain("Couldn't reach the API")
    expect(error.type).toBe('network')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not retry a TypeError that is not a network failure', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Invalid URL'))
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle(runAgent(args))

    expect(error.message).toBe('Invalid URL')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('stops waiting between attempts when the caller cancels', async () => {
    const controller = new AbortController()
    const fetchMock = vi.fn().mockRejectedValue(dropped())
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args, { signal: controller.signal }))
    await vi.advanceTimersByTimeAsync(500)
    controller.abort()

    expect((await outcome).error.name).toBe('AbortError')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not retry once the caller has already cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchMock = vi.fn().mockRejectedValue(dropped())
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle(runAgent(args, { signal: controller.signal }))

    expect(error.type).toBe('network')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries a stream request that failed to connect', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { content: 'hi' } }] })}\n\ndata: [DONE]\n\n`
          )
        )
        c.close()
      },
    })
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(dropped())
      .mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers(), body: stream })
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(streamAgent({ ...args, onChunk: () => {} }))
    await vi.advanceTimersByTimeAsync(1000)

    expect((await outcome).value.content).toBe('hi')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
