import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runAgent, streamAgent } from './llmAdapter'

const OFFLINE_MESSAGE = 'You are offline. Connect to the internet to run AI agents.'
const params = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  apiKey: 'sk-test',
  systemPrompt: 'sys',
  userMessage: 'hi',
}

let online
beforeEach(() => {
  online = true
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// The run starts online, then the connection drops while the request is in flight.
function goOfflineThenFail() {
  return vi.fn().mockImplementation(async () => {
    online = false
    throw new TypeError('Failed to fetch')
  })
}

describe('connection lost mid-run', () => {
  it('runAgent fails fast with the offline message instead of retrying', async () => {
    const fetchMock = goOfflineThenFail()
    vi.stubGlobal('fetch', fetchMock)

    const error = await runAgent(params).catch((e) => e)

    expect(error.message).toBe(OFFLINE_MESSAGE)
    expect(error.retries).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('streamAgent fails fast with the offline message instead of retrying', async () => {
    const fetchMock = goOfflineThenFail()
    vi.stubGlobal('fetch', fetchMock)

    const error = await streamAgent({ ...params, onChunk: () => {} }).catch((e) => e)

    expect(error.message).toBe(OFFLINE_MESSAGE)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('streamAgent reports offline when the stream drops after it started', async () => {
    const chunk = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n')
    let reads = 0
    const reader = {
      read: vi.fn(async () => {
        if (reads++ === 0) return { done: false, value: chunk }
        online = false
        throw new TypeError('Failed to fetch')
      }),
      releaseLock: vi.fn(),
    }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, body: { getReader: () => reader } })
    )
    const onChunk = vi.fn()

    const error = await streamAgent({ ...params, onChunk }).catch((e) => e)

    expect(onChunk).toHaveBeenCalledWith('Hel')
    expect(error.message).toBe(OFFLINE_MESSAGE)
  })

  it('still retries a network error while the browser reports online', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    const settled = runAgent(params).catch((e) => e)
    await vi.runAllTimersAsync()
    const error = await settled
    vi.useRealTimers()

    expect(error.message).toBe(
      "Couldn't reach the API. Check your internet connection and try again."
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
