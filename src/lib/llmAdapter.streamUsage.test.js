import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAgent, streamAgent } from './llmAdapter'

// Streaming runs must keep the token usage providers report, in the same shape
// as one-shot runs, instead of falling back to a characters / 4 estimate (#35).

const enc = new TextEncoder()
const sse = (events) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')

function stubStream(text) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(enc.encode(text))
        controller.close()
      },
    }),
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function stubJson(data) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => data })
  )
}

const request = (provider, onChunk = () => {}) => ({
  provider,
  model: 'test-model',
  apiKey: 'test-key',
  systemPrompt: 'sys',
  userMessage: 'hi',
  onChunk,
})

const sentBody = (fetchMock) => JSON.parse(fetchMock.mock.calls[0][1].body)

// OpenAI sends usage in one extra chunk with no choices, before [DONE].
const openAiStream = (usage) =>
  sse([
    { choices: [{ delta: { content: 'answer' } }], usage: null },
    { choices: [{ delta: {}, finish_reason: 'stop' }], usage: null },
    ...(usage ? [{ choices: [], usage }] : []),
  ]) + 'data: [DONE]\n\n'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('streaming requests ask for usage where the provider needs it', () => {
  it('asks OpenAI to include usage in the stream', async () => {
    const fetchMock = stubStream(openAiStream())
    await streamAgent(request('openai'))
    expect(sentBody(fetchMock)).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
    })
  })

  it.each([
    ['openrouter', openAiStream()],
    ['anthropic', sse([{ type: 'message_stop' }])],
  ])(
    'does not add stream_options for %s, which reports usage by default',
    async (provider, body) => {
      const fetchMock = stubStream(body)
      await streamAgent(request(provider))
      expect(sentBody(fetchMock)).not.toHaveProperty('stream_options')
    }
  )
})

describe('streamAgent reported usage', () => {
  it('reads the OpenAI usage chunk without changing the text', async () => {
    stubStream(openAiStream({ prompt_tokens: 12, completion_tokens: 34, total_tokens: 46 }))
    const chunks = []
    const result = await streamAgent(request('openai', (chunk) => chunks.push(chunk)))
    expect(chunks).toEqual(['answer'])
    expect(result.content).toBe('answer')
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 34 })
  })

  it('reads OpenRouter usage from its final chunk', async () => {
    stubStream(openAiStream({ prompt_tokens: 7, completion_tokens: 9, cost: 0.0001 }))
    const result = await streamAgent(request('openrouter'))
    expect(result.usage).toEqual({ inputTokens: 7, outputTokens: 9 })
  })

  it('combines Anthropic input tokens from message_start with the final output tokens', async () => {
    stubStream(
      sse([
        { type: 'message_start', message: { usage: { input_tokens: 25, output_tokens: 1 } } },
        { type: 'content_block_delta', delta: { type: 'text_delta', text: 'answer' } },
        { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 40 } },
        { type: 'message_stop' },
      ])
    )
    const result = await streamAgent(request('anthropic'))
    expect(result.content).toBe('answer')
    expect(result.usage).toEqual({ inputTokens: 25, outputTokens: 40 })
  })

  it('uses the last Gemini usageMetadata and counts thinking tokens as output', async () => {
    stubStream(
      sse([
        {
          candidates: [{ content: { parts: [{ text: 'ans' }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12 },
        },
        {
          candidates: [{ content: { parts: [{ text: 'wer' }] }, finishReason: 'STOP' }],
          usageMetadata: {
            promptTokenCount: 10,
            candidatesTokenCount: 20,
            thoughtsTokenCount: 5,
            totalTokenCount: 35,
          },
        },
      ])
    )
    const result = await streamAgent(request('gemini'))
    expect(result.content).toBe('answer')
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 25 })
  })

  it('returns null usage when the provider reports none', async () => {
    stubStream(openAiStream())
    const result = await streamAgent(request('openai'))
    expect(result.usage).toBeNull()
  })

  it('returns null usage when only part of it was reported', async () => {
    stubStream(
      sse([
        { type: 'message_start', message: { usage: { input_tokens: 25 } } },
        { type: 'content_block_delta', delta: { text: 'answer' } },
        { type: 'message_stop' },
      ])
    )
    const result = await streamAgent(request('anthropic'))
    expect(result.usage).toBeNull()
  })
})

describe('runAgent reports usage in the same shape', () => {
  it.each([
    [
      'openai',
      {
        choices: [{ message: { content: 'x' } }],
        usage: { prompt_tokens: 3, completion_tokens: 4 },
      },
    ],
    [
      'openrouter',
      {
        choices: [{ message: { content: 'x' } }],
        usage: { prompt_tokens: 3, completion_tokens: 4 },
      },
    ],
    ['anthropic', { content: [{ text: 'x' }], usage: { input_tokens: 3, output_tokens: 4 } }],
    [
      'gemini',
      {
        candidates: [{ content: { parts: [{ text: 'x' }] } }],
        usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4 },
      },
    ],
  ])('%s', async (provider, data) => {
    stubJson(data)
    const result = await runAgent(request(provider))
    expect(result.usage).toEqual({ inputTokens: 3, outputTokens: 4 })
  })

  it('returns null usage when the response has none', async () => {
    stubJson({ choices: [{ message: { content: 'x' } }] })
    const result = await runAgent(request('openai'))
    expect(result.usage).toBeNull()
  })
})
