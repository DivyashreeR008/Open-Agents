import { afterEach, describe, expect, it, vi } from 'vitest'
import { MISSING_API_KEY_MESSAGE } from './apiKeyMessages'
import { runAgent, streamAgent } from './llmAdapter'

const base = {
  provider: 'unknown-provider',
  model: 'x',
  apiKey: 'sk-test',
  systemPrompt: 'sys',
  userMessage: 'hi',
}

afterEach(() => vi.unstubAllGlobals())

describe('provider and key validation', () => {
  it('rejects an unknown provider for both one-shot and streaming calls', async () => {
    await expect(runAgent(base)).rejects.toThrow('Unsupported provider: unknown-provider')
    await expect(streamAgent({ ...base, onChunk: () => {} })).rejects.toThrow(
      'Unsupported provider: unknown-provider'
    )
  })

  it.each(['openai', 'anthropic', 'gemini', 'openrouter'])(
    'rejects a blank %s key with shared guidance before either call style sends a request',
    async (provider) => {
      const fetch = vi.fn()
      vi.stubGlobal('fetch', fetch)
      const request = { ...base, provider, apiKey: '   ' }
      await expect(runAgent(request)).rejects.toThrow(MISSING_API_KEY_MESSAGE)
      await expect(streamAgent({ ...request, onChunk: () => {} })).rejects.toThrow(
        MISSING_API_KEY_MESSAGE
      )
      expect(fetch).not.toHaveBeenCalled()
    }
  )
})
