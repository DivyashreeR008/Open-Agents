import { afterEach, describe, expect, it } from 'vitest'
import {
  getModelValidationError,
  getProviderModels,
  isSupportedModel,
  MODELS,
  registerProviderModels,
  resetProviderModels,
  resolveAgentModel,
  UnsupportedModelError,
} from './resolveAgentModel'

afterEach(() => {
  resetProviderModels()
})

describe('provider model registry', () => {
  it('returns built-in models from the single model list', () => {
    expect(getProviderModels('openai')).toEqual(MODELS.openai)
    expect(getProviderModels('unknown-provider')).toEqual([])
  })

  it('merges runtime models after built-ins and removes duplicates', () => {
    registerProviderModels('gemini', [
      { value: 'gemini-2.5-flash', label: 'Duplicate' },
      { value: 'gemini-live-preview', label: 'Gemini Live Preview' },
      { value: '  ', label: 'Ignored' },
      { value: 'gemini-live-preview', label: 'Duplicate dynamic' },
    ])

    const models = getProviderModels('gemini')
    expect(models.find((model) => model.value === 'gemini-2.5-flash').label).toBe(
      'Gemini 2.5 Flash'
    )
    expect(models.filter((model) => model.value === 'gemini-live-preview')).toEqual([
      { value: 'gemini-live-preview', label: 'Gemini Live Preview' },
    ])
    expect(isSupportedModel('gemini', 'gemini-live-preview')).toBe(true)
  })

  it('honours a registered model as an explicit selection', () => {
    registerProviderModels('gemini', [{ value: 'gemini-new', label: 'Gemini New' }])

    expect(resolveAgentModel({ model: 'gemini-1.5-pro' }, 'gemini', 'gemini-new')).toBe(
      'gemini-new'
    )
  })

  it('removes runtime models when the provider key changes', () => {
    registerProviderModels('gemini', [{ value: 'gemini-new', label: 'Gemini New' }])
    registerProviderModels('gemini', [])
    expect(isSupportedModel('gemini', 'gemini-new')).toBe(false)
  })
})

describe('explicit model validation', () => {
  it('returns empty when the selection is valid or omitted', () => {
    expect(getModelValidationError('openai', 'gpt-4o')).toBe('')
    expect(getModelValidationError('openai', null)).toBe('')
    expect(getModelValidationError('openai', '   ')).toBe('')
  })

  it('explains an unsupported selection with guidance', () => {
    const message = getModelValidationError('anthropic', 'made-up-model')
    expect(message).toContain('The selected model "made-up-model" is not supported by Anthropic')
    expect(message).toContain('Choose a model from the list')
    expect(message).toContain('src/lib/resolveAgentModel.js')
  })

  it('throws a typed error instead of silently falling back', () => {
    const agent = { provider: 'openai', model: 'gpt-4o' }
    expect(() => resolveAgentModel(agent, 'openai', 'future-model')).toThrow(UnsupportedModelError)
  })
})
