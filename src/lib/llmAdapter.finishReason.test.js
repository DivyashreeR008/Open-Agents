import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAgent, streamAgent } from './llmAdapter'

// Providers say why a response ended. A response cut off at the token limit
// or by a filter must not look like a finished one (#34).

const enc = new TextEncoder()
const sse = (events) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')

function stubStream(text) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(enc.encode(text))
          controller.close()
        },
      }),
    })
  )
}

function stubJson(data) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => data })
  )
}

const request = (provider) => ({
  provider,
  model: 'test-model',
  apiKey: 'test-key',
  systemPrompt: 'sys',
  userMessage: 'hi',
  onChunk: () => {},
})

const openAiStream = (reason) =>
  sse([
    { choices: [{ delta: { content: 'partial' } }] },
    { choices: [{ delta: {}, finish_reason: reason }] },
  ]) + 'data: [DONE]\n\n'

const anthropicStream = (reason) =>
  sse([
    { type: 'message_start', message: { usage: { input_tokens: 5 } } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'partial' } },
    { type: 'message_delta', delta: { stop_reason: reason }, usage: { output_tokens: 9 } },
    { type: 'message_stop' },
  ])

const geminiStream = (reason) =>
  sse([
    { candidates: [{ content: { parts: [{ text: 'part' }] } }] },
    { candidates: [{ content: { parts: [{ text: 'ial' }] }, finishReason: reason }] },
  ])

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('streamAgent finish reason', () => {
  it.each([
    ['openai', 'stop', 'stop', openAiStream('stop')],
    ['openai', 'length', 'length', openAiStream('length')],
    ['openai', 'content_filter', 'content_filter', openAiStream('content_filter')],
    ['openrouter', 'length', 'length', openAiStream('length')],
    ['anthropic', 'end_turn', 'stop', anthropicStream('end_turn')],
    ['anthropic', 'max_tokens', 'length', anthropicStream('max_tokens')],
    ['gemini', 'STOP', 'stop', geminiStream('STOP')],
    ['gemini', 'MAX_TOKENS', 'length', geminiStream('MAX_TOKENS')],
    ['gemini', 'SAFETY', 'content_filter', geminiStream('SAFETY')],
  ])('%s: reports %s as %s', async (provider, providerFinishReason, finishReason, body) => {
    stubStream(body)
    const result = await streamAgent(request(provider))
    expect(result.content).toBe('partial')
    expect(result).toMatchObject({ finishReason, providerFinishReason })
  })

  it('reports no finish reason when the provider sends none', async () => {
    stubStream(sse([{ choices: [{ delta: { content: 'partial' } }] }]) + 'data: [DONE]\n\n')
    const result = await streamAgent(request('openai'))
    expect(result).toMatchObject({ content: 'partial', finishReason: null })
  })
})

describe('runAgent finish reason', () => {
  it.each([
    ['openai', { choices: [{ message: { content: 'x' }, finish_reason: 'length' }] }, 'length'],
    ['openrouter', { choices: [{ message: { content: 'x' }, finish_reason: 'stop' }] }, 'stop'],
    ['anthropic', { content: [{ text: 'x' }], stop_reason: 'max_tokens' }, 'length'],
    [
      'gemini',
      { candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }] },
      'length',
    ],
  ])('%s: reports the end reason of a one-shot response', async (provider, data, expected) => {
    stubJson(data)
    const result = await runAgent(request(provider))
    expect(result.content).toBe('x')
    expect(result.finishReason).toBe(expected)
  })
})
