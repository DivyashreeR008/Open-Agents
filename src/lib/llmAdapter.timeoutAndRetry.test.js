import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REQUEST_TIMEOUT_MS, runAgent, streamAgent } from './llmAdapter'

const args = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  apiKey: 'sk-test',
  systemPrompt: 'sys',
  userMessage: 'hi',
}

const okBody = { choices: [{ message: { content: 'answer' } }], usage: { total_tokens: 3 } }

function reply(status, { headers = {}, body = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body,
  }
}

// A fetch that never answers on its own but rejects once its signal aborts.
function hangingFetch() {
  return vi.fn(
    (url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener('abort', () =>
          reject(new DOMException('The operation was aborted.', 'AbortError'))
        )
      })
  )
}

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

describe('request deadline', () => {
  it('gives up on a request that never answers and says so', async () => {
    const fetchMock = hangingFetch()
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1)
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    const { error } = await outcome

    expect(error.type).toBe('timeout')
    expect(error.provider).toBe('openai')
    expect(error.message).toContain('did not respond within 120 seconds')
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
    // A request that timed out is reported, not retried: three waits of two
    // minutes would be worse than the failure.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects even when the fetch implementation ignores the abort signal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {}))
    )

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)

    expect((await outcome).error.type).toBe('timeout')
  })

  it('does not time out a request that answers in time and leaves no timer behind', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(200, { body: okBody }))
    )

    const result = await runAgent(args)

    expect(result.content).toBe('answer')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('times out a response whose body never arrives', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: () => new Promise(() => {}),
      }))
    )

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)

    expect((await outcome).error.type).toBe('timeout')
  })

  it('reports a caller cancel as a cancel, not as a timeout', async () => {
    const controller = new AbortController()
    vi.stubGlobal('fetch', hangingFetch())

    const outcome = settle(runAgent(args, { signal: controller.signal }))
    await vi.advanceTimersByTimeAsync(1000)
    controller.abort()
    const { error } = await outcome

    expect(error.name).toBe('AbortError')
    expect(error.type).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('times out a stream that goes quiet and keeps the text received so far', async () => {
    const encoder = new TextEncoder()
    const cancel = vi.fn()
    let sent = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: {
          getReader: () => ({
            read: () => {
              if (!sent) {
                sent = true
                return Promise.resolve({
                  done: false,
                  value: encoder.encode(
                    `data: ${JSON.stringify({ choices: [{ delta: { content: 'partial ' } }] })}\n\n`
                  ),
                })
              }
              return new Promise(() => {})
            },
            cancel: () => {
              cancel()
              return Promise.resolve()
            },
          }),
        },
      }))
    )
    const chunks = []

    const outcome = settle(streamAgent({ ...args, onChunk: (c) => chunks.push(c) }))
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    const { error } = await outcome

    expect(chunks).toEqual(['partial '])
    expect(error.type).toBe('timeout')
    expect(error.partialContent).toBe('partial ')
    expect(cancel).toHaveBeenCalled()
  })

  it('times out a stream request that never gets a response', async () => {
    vi.stubGlobal('fetch', hangingFetch())

    const outcome = settle(streamAgent({ ...args, onChunk: () => {} }))
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)

    expect((await outcome).error.type).toBe('timeout')
  })
})

describe('retrying temporary server failures', () => {
  it.each([502, 503, 504])('retries a %i once and returns the answer', async (status) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(status))
      .mockResolvedValueOnce(reply(200, { body: okBody }))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    const { value } = await outcome

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(value.content).toBe('answer')
  })

  it('backs off 1s then 2s and stops after three attempts, saying how often it retried', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(503, { body: { error: { message: 'busy' } } }))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1999)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    const { error } = await outcome

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(error.status).toBe(503)
    expect(error.message).toContain('temporarily unavailable')
    expect(error.message).toContain('Retried 2 times and it is still failing.')
    expect(error.message).toContain('Details: busy')
  })

  it('waits as long as Retry-After says before the next attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(503, { headers: { 'retry-after': '5' } }))
      .mockResolvedValueOnce(reply(200, { body: okBody }))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(4999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)

    expect((await outcome).value.content).toBe('answer')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not sit through a Retry-After longer than the cap', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(503, { headers: { 'retry-after': '90' } }))
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle(runAgent(args))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(error.status).toBe(503)
    expect(error.retryAfterMs).toBe(90000)
  })

  it.each([400, 404, 500])('does not retry a %i', async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(reply(status))
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle(runAgent(args))

    expect(error).toBeInstanceOf(Error)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(error.message).not.toContain('Retried')
  })

  it('stops waiting between attempts when the caller cancels', async () => {
    const controller = new AbortController()
    const fetchMock = vi.fn().mockResolvedValue(reply(503))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args, { signal: controller.signal }))
    await vi.advanceTimersByTimeAsync(500)
    controller.abort()

    expect((await outcome).error.name).toBe('AbortError')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries a stream request before any text has been read', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { content: 'hello' } }] })}\n\ndata: [DONE]\n\n`
          )
        )
        c.close()
      },
    })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(502))
      .mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers(), body: stream })
    vi.stubGlobal('fetch', fetchMock)
    const chunks = []

    const outcome = settle(streamAgent({ ...args, onChunk: (c) => chunks.push(c) }))
    await vi.advanceTimersByTimeAsync(1000)
    const { value } = await outcome

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(chunks).toEqual(['hello'])
    expect(value.content).toBe('hello')
  })

  it('still retries a 429 and honours its Retry-After', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        reply(429, { headers: { 'retry-after': '3' }, body: { error: { message: 'slow down' } } })
      )
      .mockResolvedValueOnce(reply(200, { body: okBody }))
    vi.stubGlobal('fetch', fetchMock)

    const outcome = settle(runAgent(args))
    await vi.advanceTimersByTimeAsync(2999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)

    expect((await outcome).value.content).toBe('answer')
  })
})
