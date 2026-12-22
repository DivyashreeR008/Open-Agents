import { describe, expect, it } from 'vitest'
import { MODEL_MAP, resolveAgentModel } from './resolveAgentModel'

describe('resolveAgentModel array agent', () => {
  it('rejects an explicit selection that is not a model', () => {
    expect(() => resolveAgentModel([], 'gemini', 'not-a-model')).toThrow(
      /not supported by Google Gemini/
    )
  })

  it('falls back to the OpenAI default for an unknown provider', () => {
    expect(resolveAgentModel(null, 'unknown', '')).toBe(MODEL_MAP.openai)
  })
})
