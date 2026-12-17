import { describe, expect, it } from 'vitest'
import { validateProviderKey } from './providerKeyValidation'

const accepted = [
  ['openai', ''],
  ['openai', 'sk-live-key'],
  ['anthropic', 'sk-ant-live'],
  ['gemini', 'AIza-live'],
  ['openrouter', 'sk-or-live'],
  ['unknown-provider', 'sk-test'],
]

const mismatches = [
  ['openai', 'sk-ant-mismatched', /Anthropic key/],
  ['anthropic', 'AIza-live', /Gemini key/],
  ['gemini', 'sk-live-key', /OpenAI key/],
  ['openrouter', 'AIza-live', /Gemini key/],
]

describe('provider key validation', () => {
  it('accepts an empty value, matching prefixes, and unknown providers', () => {
    accepted.forEach(([provider, key]) => {
      expect(validateProviderKey(provider, key)).toBe('')
    })
  })

  it('names the provider that owns a mismatched key', () => {
    mismatches.forEach(([provider, key, expected]) => {
      expect(validateProviderKey(provider, key)).toMatch(expected)
    })
  })

  it('gives the expected prefix hint for unrecognized key formats and ignores non-strings', () => {
    expect(validateProviderKey('openai', 'token-xyz')).toBe(
      'This does not look like an OpenAI key. Expected a key starting with sk-.'
    )
    expect(validateProviderKey('anthropic', 'token-xyz')).toBe(
      'This does not look like an Anthropic key. Expected a key starting with sk-ant-.'
    )
    expect(validateProviderKey('gemini', 'token-xyz')).toBe(
      'This does not look like an Gemini key. Expected a key starting with AIza.'
    )
    expect(validateProviderKey('openrouter', 'token-xyz')).toBe(
      'This does not look like an OpenRouter key. Expected a key starting with sk-or-.'
    )
    expect(validateProviderKey('openai', null)).toBe('')
    expect(validateProviderKey('openai', 12345)).toBe('')
  })
})
