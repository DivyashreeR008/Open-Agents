import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchGeminiModels, runAgent } from './llmAdapter'

const ask = (overrides = {}, options) =>
  runAgent(
    {
      provider: 'openai',
      model: 'm1',
      apiKey: 'key-1',
      systemPrompt: 'sys',
      userMessage: 'hi',
      ...overrides,
    },
    options
  )

const reply = (data, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => data,
})

const stub = (response) => {
  const fetch = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const sent = (fetch) => {
  const [url, init] = fetch.mock.calls[0]
  return { url, init, headers: init.headers, body: JSON.parse(init.body) }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('runAgent guards', () => {
  it.each([
    [{ provider: 'nobody' }, 'Unsupported provider: nobody'],
    [{ apiKey: undefined }, 'Please provide an API key'],
    [{ apiKey: '' }, 'Please provide an API key'],
    [{ apiKey: '   ' }, 'Please provide an API key'],
  ])('rejects %o before any request', async (overrides, message) => {
    const fetch = stub(reply({}))
    await expect(ask(overrides)).rejects.toThrow(message)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('runAgent requests', () => {
  const chat = {
    model: 'm1',
    messages: [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hi' },
    ],
    max_tokens: 4096,
  }

  it.each([
    ['openai', 'https://api.openai.com/v1/chat/completions'],
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions'],
  ])('builds the %s chat request without streaming', async (provider, url) => {
    const fetch = stub(reply({}))
    await ask({ provider })
    const request = sent(fetch)
    expect(request.url).toBe(url)
    expect(request.init.method).toBe('POST')
    expect(request.headers.Authorization).toBe('Bearer key-1')
    expect(request.body).toEqual(chat)
  })

  it('adds the OpenRouter attribution headers', async () => {
    const fetch = stub(reply({}))
    await ask({ provider: 'openrouter' })
    expect(sent(fetch).headers).toMatchObject({
      'HTTP-Referer': 'https://open-agents.app',
      'X-Title': 'OpenAgents',
    })
  })

  it('builds the Anthropic request', async () => {
    const fetch = stub(reply({}))
    await ask({ provider: 'anthropic' })
    const request = sent(fetch)
    expect(request.url).toBe('https://api.anthropic.com/v1/messages')
    expect(request.headers).toMatchObject({
      'x-api-key': 'key-1',
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    })
    expect(request.body).toEqual({
      model: 'm1',
      max_tokens: 4096,
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
    })
  })

  it('builds the Gemini request with the key in the URL', async () => {
    const fetch = stub(reply({}))
    await ask({ provider: 'gemini' })
    const request = sent(fetch)
    expect(request.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/m1:generateContent?key=key-1'
    )
    expect(request.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(request.body).toEqual({ contents: [{ parts: [{ text: 'sys\n\nhi' }] }] })
  })

  it('forwards the abort signal', async () => {
    const fetch = stub(reply({}))
    const { signal } = new AbortController()
    await ask({}, { signal })
    expect(sent(fetch).init.signal).toBe(signal)
  })
})

const openAiShape = {
  choices: [{ message: { content: 'out' } }],
  usage: { prompt_tokens: 2, completion_tokens: 3 },
}

describe('runAgent responses', () => {
  it.each([
    ['openai', openAiShape],
    ['openrouter', openAiShape],
    ['anthropic', { content: [{ text: 'out' }], usage: { input_tokens: 2, output_tokens: 3 } }],
    [
      'gemini',
      {
        candidates: [{ content: { parts: [{ text: 'out' }] } }],
        usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3 },
      },
    ],
  ])('parses content, tokens and a rounded duration for %s', async (provider, data) => {
    stub(reply(data))
    vi.spyOn(performance, 'now').mockReturnValueOnce(10).mockReturnValueOnce(25.6)
    await expect(ask({ provider })).resolves.toEqual({
      content: 'out',
      tokens: 5,
      duration: 16,
      // These payloads do not say why the response ended.
      finishReason: null,
      providerFinishReason: null,
      retries: [],
    })
  })

  it.each(['openai', 'openrouter', 'anthropic', 'gemini'])(
    'falls back to empty values for an empty %s payload',
    async (provider) => {
      stub(reply({}))
      await expect(ask({ provider })).resolves.toMatchObject({ content: '', tokens: 0 })
    }
  )

  it.each(['openai', 'anthropic', 'gemini'])(
    'uses the fallbacks for a %s body that is not JSON',
    async (provider) => {
      stub({
        ok: true,
        status: 200,
        json: async () => JSON.parse('<html>'),
      })
      await expect(ask({ provider })).resolves.toMatchObject({ content: '', tokens: 0 })
    }
  )

  it('uses the fallbacks for a null body', async () => {
    stub(reply(null))
    await expect(ask()).resolves.toMatchObject({ content: '', tokens: 0 })
  })

  it('does not hide an abort while the body is read', async () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError')
    stub({ ok: true, status: 200, json: () => Promise.reject(abort) })
    await expect(ask()).rejects.toBe(abort)
  })
})

describe('runAgent failures', () => {
  // Network errors and 500s are retried, so the waits need fake timers.
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each(['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.'])(
    'explains the network error "%s"',
    async (message) => {
      const fetch = vi.fn().mockRejectedValue(new TypeError(message))
      vi.stubGlobal('fetch', fetch)
      const pending = ask()
      const settled = pending.then(
        (value) => ({ value }),
        (error) => ({ error })
      )
      await vi.runAllTimersAsync()
      const { error } = await settled
      expect(error.message).toContain("Couldn't reach the API.")
      expect(fetch).toHaveBeenCalledTimes(3)
    }
  )

  it('passes an unrelated TypeError through', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('bad header value')))
    await expect(ask()).rejects.toThrow('bad header value')
  })

  it.each(['openai', 'openrouter', 'anthropic', 'gemini'])(
    'reports a rejected %s key',
    async (provider) => {
      stub(reply({ error: { message: 'no' } }, 401))
      await expect(ask({ provider })).rejects.toMatchObject({ type: 'invalid_api_key', provider })
    }
  )

  it.each([
    [403, 'Access forbidden'],
    [500, 'The API server encountered an error'],
    [418, 'API returned status 418'],
  ])('uses the message for status %i', async (status, message) => {
    stub(reply({ error: { message: 'why' } }, status))
    const pending = ask()
    const settled = pending.then(
      (value) => ({ value }),
      (error) => ({ error })
    )
    await vi.runAllTimersAsync()
    const { error } = await settled
    expect(error.message).toContain(message)
  })

  it('reports an exhausted quota without retrying', async () => {
    const fetch = stub({
      ...reply({ error: { code: 'insufficient_quota', message: 'quota' } }, 429),
      headers: new Headers(),
    })
    await expect(ask()).rejects.toMatchObject({ type: 'quota_exhausted', status: 429 })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('reports a rate limit that asks for a long wait', async () => {
    stub({
      ...reply({ error: { message: 'too many requests' } }, 429),
      headers: new Headers({ 'retry-after': '90' }),
    })
    await expect(ask()).rejects.toMatchObject({ type: 'rate_limited', retryAfterMs: 90000 })
  })
})

describe('fetchGeminiModels', () => {
  it('keeps generation models, strips the prefix and falls back to the id', async () => {
    stub(
      reply({
        models: [
          {
            name: 'models/gemini-a',
            displayName: 'Gemini A',
            supportedGenerationMethods: ['generateContent'],
          },
          { name: 'models/gemini-b', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/embed', supportedGenerationMethods: ['embedContent'] },
          { name: 'models/unknown' },
        ],
      })
    )
    await expect(fetchGeminiModels('key-1')).resolves.toEqual([
      { value: 'gemini-a', label: 'Gemini A' },
      { value: 'gemini-b', label: 'gemini-b' },
    ])
  })
})
