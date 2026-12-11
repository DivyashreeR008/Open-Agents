import { useEffect, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ApiKeyBar from './ApiKeyBar'
import { expectNoA11yViolations } from '../test/a11y'
import { MODEL_MAP } from '../lib/resolveAgentModel'

const mocks = vi.hoisted(() => ({ fetchGeminiModels: vi.fn() }))

vi.mock('../lib/llmAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchGeminiModels: mocks.fetchGeminiModels,
}))

const GEMINI_LIST = [
  { value: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
  { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { value: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
]

const current = {}

// `resetModelOnProviderChange` mirrors AgentRunner, which sets the provider's
// default model on every provider change. Without it the harness behaves like
// SuitesPage, which keeps the previous provider's model.
function Harness({ initialProvider = 'gemini', initialModel = '', resetModelOnProviderChange }) {
  const [provider, setProvider] = useState(initialProvider)
  const [apiKey, setApiKey] = useState('AIza-first-key')
  const [saveForSession, setSaveForSession] = useState(false)
  const [model, setModel] = useState(initialModel)
  current.model = model

  useEffect(() => {
    if (resetModelOnProviderChange) setModel(MODEL_MAP[provider])
  }, [provider, resetModelOnProviderChange])

  return (
    <MemoryRouter>
      <ApiKeyBar
        provider={provider}
        setProvider={setProvider}
        apiKey={apiKey}
        setApiKey={setApiKey}
        saveForSession={saveForSession}
        setSaveForSession={setSaveForSession}
        agentProvider="any"
        model={model}
        setModel={setModel}
      />
    </MemoryRouter>
  )
}

const modelTrigger = () => screen.getByRole('button', { name: 'Model' })
const waitForLookup = () => act(() => vi.advanceTimersByTimeAsync(400))
const unavailableNotice = () => screen.queryByText(/is not available for this Gemini key/)

function pickModel(label) {
  fireEvent.click(modelTrigger())
  fireEvent.click(screen.getByRole('option', { name: label }))
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  mocks.fetchGeminiModels.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ApiKeyBar keeps the chosen Gemini model', () => {
  it('keeps the selected model when the loaded list includes it', async () => {
    mocks.fetchGeminiModels.mockResolvedValue(GEMINI_LIST)
    render(<Harness initialModel="gemini-2.5-flash" />)
    await waitForLookup()

    expect(mocks.fetchGeminiModels).toHaveBeenCalledTimes(1)
    expect(current.model).toBe('gemini-2.5-flash')
    expect(modelTrigger()).toHaveTextContent('Gemini 2.5 Flash')
    expect(unavailableNotice()).not.toBeInTheDocument()
  })

  it('keeps a model the user picked when the list loads again for a new key', async () => {
    mocks.fetchGeminiModels.mockResolvedValue(GEMINI_LIST)
    render(<Harness />)
    await waitForLookup()
    // With nothing selected, the first listed model is still filled in.
    expect(current.model).toBe('gemini-2.0-flash')

    pickModel('Gemini 2.5 Pro')
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'AIza-second-key' } })
    await waitForLookup()

    expect(mocks.fetchGeminiModels).toHaveBeenLastCalledWith('AIza-second-key')
    expect(current.model).toBe('gemini-2.5-pro')
    expect(modelTrigger()).toHaveTextContent('Gemini 2.5 Pro')
  })

  it('tells the user when the chosen model is not in the list and keeps it visible', async () => {
    mocks.fetchGeminiModels.mockResolvedValue(GEMINI_LIST)
    const { container } = render(<Harness initialModel="gemini-1.5-pro" />)
    await waitForLookup()

    expect(current.model).toBe('gemini-1.5-pro')
    expect(modelTrigger()).toHaveTextContent('Gemini 1.5 Pro (unavailable)')
    expect(unavailableNotice()).toHaveTextContent(
      'Gemini 1.5 Pro is not available for this Gemini key. Choose another model.'
    )
    expect(unavailableNotice()).toHaveAttribute('role', 'status')

    vi.useRealTimers()
    await expectNoA11yViolations(container)

    pickModel('Gemini 2.5 Pro')
    expect(current.model).toBe('gemini-2.5-pro')
    expect(unavailableNotice()).not.toBeInTheDocument()
  })

  it('shows the active model while the list loads and after a failed lookup', async () => {
    let rejectLookup
    mocks.fetchGeminiModels.mockReturnValue(
      new Promise((_, reject) => {
        rejectLookup = reject
      })
    )
    render(<Harness initialModel="gemini-2.5-flash" />)
    await waitForLookup()

    expect(modelTrigger()).toBeDisabled()
    expect(modelTrigger()).toHaveTextContent('Gemini 2.5 Flash')

    await act(async () => rejectLookup(new Error('bad key')))

    expect(screen.getByText('Could not load Gemini models. Check your API key.')).toBeVisible()
    expect(modelTrigger()).toBeEnabled()
    expect(modelTrigger()).toHaveTextContent('Gemini 2.5 Flash')
    expect(current.model).toBe('gemini-2.5-flash')
    expect(unavailableNotice()).not.toBeInTheDocument()
  })
})

describe('ApiKeyBar after switching to Gemini from another provider', () => {
  const switchToGemini = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Provider' }))
    fireEvent.click(screen.getByRole('option', { name: /Gemini/ }))
  }

  it('fills in the first Gemini model instead of keeping the previous provider model', async () => {
    let resolveLookup
    mocks.fetchGeminiModels.mockReturnValue(
      new Promise((resolve) => {
        resolveLookup = resolve
      })
    )
    render(<Harness initialProvider="openai" initialModel="gpt-4o" />)

    switchToGemini()
    await waitForLookup()
    // While the list loads, the other provider's model is not shown for Gemini.
    expect(modelTrigger()).not.toHaveTextContent(/gpt-4o/i)

    await act(async () => resolveLookup(GEMINI_LIST))

    expect(current.model).toBe('gemini-2.0-flash')
    expect(modelTrigger()).toHaveTextContent('Gemini 2.0 Flash')
    expect(modelTrigger()).not.toHaveTextContent('(unavailable)')
    expect(unavailableNotice()).not.toBeInTheDocument()
  })

  it('keeps the Gemini default that the runner sets on a provider change', async () => {
    mocks.fetchGeminiModels.mockResolvedValue(GEMINI_LIST)
    render(<Harness initialProvider="openai" initialModel="gpt-4o" resetModelOnProviderChange />)

    switchToGemini()
    await waitForLookup()

    expect(current.model).toBe(MODEL_MAP.gemini)
    expect(unavailableNotice()).not.toBeInTheDocument()
  })
})
