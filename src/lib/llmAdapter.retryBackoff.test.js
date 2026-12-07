import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeRetryDelayMs, runAgent, streamAgent } from './llmAdapter'

const enc = new TextEncoder()

const args = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  apiKey: 'sk-test',
  systemPrompt: 'sys',
  userMessage: 'hi',
}

function response(status, headers = new Headers(), body = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    json: async () => body,
  }
}

function okResponse(content = 'hello') {
  return response(200, new Headers(), {
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 1, completion_tokens: 1 },
  })
}

function sseStream(chunks) {
  return new ReadableStream({
    start(c) {
      for (const text of chunks) {
        c.enqueue(
          enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n`)
        )
      }
      c.enqueue(enc.encode('data: [DONE]\n'))
      c.close()
    },
  })
}

// Start a call and capture its outcome so a rejection never goes unhandled
// while fake timers are being advanced.
function settle(promise) {
  return promise.then(
    (value) => ({ value }),
    (error) => ({ error })
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  // Deterministic jitter: every backoff wait is exactly half its ceiling.
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('computeRetryDelayMs', () => {
  it('jitters the exponential backoff: half the ceiling with random 0.5', () => {
    expect(computeRetryDelayMs(1, null, () => 0.5)).toBe(500)
    expect(computeRetryDelayMs(2, null, () => 0.5)).toBe(1000)
    expect(computeRetryDelayMs(3, null, () => 0.5)).toBe(2000)
  })

  it('caps the backoff at twenty seconds', () => {
    expect(computeRetryDelayMs(6, null, () => 1)).toBe(20000)
    expect(computeRetryDelayMs(10, null, () => 1)).toBe(20000)
  })

  it('never waits when random draws zero', () => {
    expect(computeRetryDelayMs(1, null, () => 0)).toBe(0)
  })

  it('honours a provider Retry-After exactly, without jitter', () => {
    expect(computeRetryDelayMs(1, 5000, () => 0)).toBe(5000)
    expect(computeRetryDelayMs(2, 250, () => 1)).toBe(250)
  })
})

describe('backoff schedule', () => {
  it('waits 500ms then 1000ms across two 429s before succeeding', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(429, new Headers(), { error: { message: 'slow' } }))
      .mockResolvedValueOnce(response(429, new Headers(), { error: { message: 'slow' } }))
      .mockResolvedValueOnce(okResponse('after retries'))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    for (let i = 0; i < 20 && vi.getTimerCount() === 0; i += 1) {
      await Promise.resolve()
    }
    expect(vi.getTimerCount()).toBe(1)

    await vi.advanceTimersByTimeAsync(499)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(999)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(1)
    const { value, error } = await outcome

    expect(error).toBeUndefined()
    expect(value.content).toBe('after retries')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(value.retries).toEqual([
      { attempt: 1, status: 429, delayMs: 500 },
      { attempt: 2, status: 429, delayMs: 1000 },
    ])
  })

  it('reports no retries when the first attempt succeeds', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse('first try'))
    vi.stubGlobal('fetch', fetchMock)

    const { value } = await settle(runAgent(args))

    expect(value.content).toBe('first try')
    expect(value.retries).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not retry a 401', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(response(401, new Headers(), { error: { message: 'bad key' } }))
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle(runAgent(args))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(error.type).toBe('invalid_api_key')
    expect(error.retries).toEqual([])
  })

  it('does not retry a 403', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(response(403, new Headers(), { error: { message: 'forbidden' } }))
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle(runAgent(args))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(error.message).toContain('Access forbidden')
    expect(error.retries).toEqual([])
  })
})

describe('5xx retries', () => {
  it('retries 500s and succeeds on the third attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(500, new Headers(), { error: { message: 'boom' } }))
      .mockResolvedValueOnce(response(503, new Headers(), { error: { message: 'down' } }))
      .mockResolvedValueOnce(okResponse('recovered'))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.runAllTimersAsync()
    const { value, error } = await outcome

    expect(error).toBeUndefined()
    expect(value.content).toBe('recovered')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(value.retries).toEqual([
      { attempt: 1, status: 500, delayMs: 500 },
      { attempt: 2, status: 503, delayMs: 1000 },
    ])
  })

  it('gives up after three 500s and reports the retries', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(response(500, new Headers(), { error: { message: 'boom' } }))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.runAllTimersAsync()
    const { error } = await outcome

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(error.type).toBe('server_error')
    expect(error.status).toBe(500)
    expect(error.message).toContain('Retried 2 times')
    expect(error.retries).toEqual([
      { attempt: 1, status: 500, delayMs: 500 },
      { attempt: 2, status: 500, delayMs: 1000 },
    ])
  })
})

describe('network retries', () => {
  it('retries network errors and succeeds on the third attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(okResponse('recovered'))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.runAllTimersAsync()
    const { value, error } = await outcome

    expect(error).toBeUndefined()
    expect(value.content).toBe('recovered')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(value.retries).toEqual([
      { attempt: 1, status: 'network', delayMs: 500 },
      { attempt: 2, status: 'network', delayMs: 1000 },
    ])
  })

  it('gives up after three network failures with the connection message', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.runAllTimersAsync()
    const { error } = await outcome

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(error.message).toBe(
      "Couldn't reach the API. Check your internet connection and try again."
    )
    expect(error.retries).toHaveLength(2)
  })
})

describe('streaming retries', () => {
  it('retries a 500 before streaming and reports the attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(500, new Headers(), { error: { message: 'boom' } }))
      .mockResolvedValueOnce({
        ...response(200, new Headers(), null),
        body: sseStream(['Hel', 'lo']),
      })
    vi.stubGlobal('fetch', fetchMock)
    const onChunk = vi.fn()

    const outcome = settle(streamAgent({ ...args, onChunk }))
    await vi.runAllTimersAsync()
    const { value, error } = await outcome

    expect(error).toBeUndefined()
    expect(value.content).toBe('Hello')
    expect(onChunk.mock.calls.map((c) => c[0])).toEqual(['Hel', 'lo'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(value.retries).toEqual([{ attempt: 1, status: 500, delayMs: 500 }])
  })
})
