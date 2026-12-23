import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getModelValidationError,
  getProviderModels,
  resetProviderModels,
} from '../lib/resolveAgentModel'
import ApiKeyBar from './ApiKeyBar'

const mocks = vi.hoisted(() => ({ fetchGeminiModels: vi.fn() }))

vi.mock('../lib/llmAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchGeminiModels: mocks.fetchGeminiModels,
}))

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  resetProviderModels()
  mocks.fetchGeminiModels.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  resetProviderModels()
})

describe('ApiKeyBar Gemini model registration', () => {
  it('shares fetched Gemini models with the central model list and validation', async () => {
    mocks.fetchGeminiModels.mockResolvedValue([
      { value: 'gemini-3-live', label: 'Gemini 3 Live' },
      { value: 'gemini-3-flash', label: 'Gemini 3 Flash' },
    ])
    const setModel = vi.fn()

    const { unmount } = render(
      <MemoryRouter>
        <ApiKeyBar
          provider="gemini"
          setProvider={vi.fn()}
          apiKey="gemini-key"
          setApiKey={vi.fn()}
          saveForSession={false}
          setSaveForSession={vi.fn()}
          agentProvider="gemini"
          model=""
          setModel={setModel}
        />
      </MemoryRouter>
    )

    expect(getModelValidationError('gemini', 'gemini-3-live')).toContain('not supported')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })

    expect(getProviderModels('gemini').map((model) => model.value)).toContain('gemini-3-live')
    expect(getModelValidationError('gemini', 'gemini-3-live')).toBe('')
    expect(setModel).toHaveBeenCalledWith('gemini-3-live')

    unmount()
    expect(getModelValidationError('gemini', 'gemini-3-live')).toContain('not supported')
  })
})
