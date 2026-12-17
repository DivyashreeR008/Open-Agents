import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MISSING_API_KEY_MESSAGE } from '../lib/apiKeyMessages'
import ApiKeyBar from './ApiKeyBar'

const mocks = vi.hoisted(() => ({
  fetchGeminiModels: vi.fn(),
  getGlobalKeys: vi.fn(),
  getAvailableProviders: vi.fn(),
  shortcuts: {},
}))

vi.mock('../lib/llmAdapter', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchGeminiModels: mocks.fetchGeminiModels,
}))
vi.mock('../lib/globalKeys', () => ({
  getGlobalKeys: mocks.getGlobalKeys,
  getAvailableProviders: mocks.getAvailableProviders,
}))
vi.mock('../hooks/useKeyboardShortcuts', () => ({
  useKeyboardShortcuts: (map) => Object.assign(mocks.shortcuts, map),
}))
vi.mock('./CustomSelect', () => ({
  default: ({ label, value, onChange, options, disabled }) => (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">none</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}))

const spies = {}

function Harness({ agentProvider = 'any', ...initial }) {
  const [provider, setProvider] = useState(initial.provider ?? 'openai')
  const [apiKey, setApiKey] = useState(initial.apiKey ?? '')
  const [saveForSession, setSaveForSession] = useState(initial.saveForSession ?? false)
  const [model, setModel] = useState('')
  spies.provider = provider
  spies.model = model
  return (
    <MemoryRouter>
      <ApiKeyBar
        provider={provider}
        setProvider={setProvider}
        apiKey={apiKey}
        setApiKey={setApiKey}
        saveForSession={saveForSession}
        setSaveForSession={setSaveForSession}
        agentProvider={agentProvider}
        model={model}
        setModel={setModel}
      />
    </MemoryRouter>
  )
}

const keyInput = () => screen.getByLabelText('API key')
const select = (name) => screen.getByRole('combobox', { name })
const optionValues = (name) => [...select(name).options].map((o) => o.value).filter(Boolean)
const choose = (name, value) => fireEvent.change(select(name), { target: { value } })
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.useFakeTimers()
  mocks.fetchGeminiModels.mockReset()
  mocks.getGlobalKeys.mockReset().mockReturnValue({})
  mocks.getAvailableProviders.mockReset().mockReturnValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ApiKeyBar providers and saved keys', () => {
  it('limits the options to the provider the agent requires', () => {
    render(<Harness agentProvider="anthropic" provider="anthropic" />)
    expect(optionValues('Provider')).toEqual(['anthropic'])
  })

  it('ignores a shortcut for a provider that is not offered', () => {
    render(<Harness agentProvider="anthropic" provider="anthropic" />)
    act(() => {
      mocks.shortcuts['Alt+1']()
      mocks.shortcuts['Alt+3']()
    })
    expect(spies.provider).toBe('anthropic')
  })

  it('switches provider from a shortcut when it is offered', () => {
    render(<Harness />)
    act(() => mocks.shortcuts['Alt+2']())
    expect(spies.provider).toBe('anthropic')
  })

  it('fills an empty field from the saved key', () => {
    mocks.getGlobalKeys.mockReturnValue({ openai: 'saved-key' })
    render(<Harness />)
    expect(keyInput()).toHaveValue('saved-key')
  })

  it('does not overwrite a typed key with the saved one', () => {
    mocks.getGlobalKeys.mockReturnValue({ openai: 'saved-key' })
    render(<Harness apiKey="typed-key" />)
    expect(keyInput()).toHaveValue('typed-key')
  })

  it('applies the default provider once and keeps a later manual choice', () => {
    mocks.getGlobalKeys.mockReturnValue({ defaultProvider: 'anthropic' })
    render(<Harness />)
    expect(spies.provider).toBe('anthropic')
    choose('Provider', 'openrouter')
    expect(spies.provider).toBe('openrouter')
  })

  it.each([
    ['the agent requires a provider', 'openai', 'anthropic'],
    ['the stored default is unknown', 'any', 'nobody'],
  ])('keeps the current provider when %s', (_, agentProvider, defaultProvider) => {
    mocks.getGlobalKeys.mockReturnValue({ defaultProvider })
    render(<Harness agentProvider={agentProvider} />)
    expect(spies.provider).toBe('openai')
  })

  it('offers the models of the selected provider', () => {
    render(<Harness />)
    const openai = optionValues('Model')
    choose('Provider', 'anthropic')
    expect(optionValues('Model')).not.toEqual(openai)
    expect(optionValues('Model').length).toBeGreaterThan(0)
  })
})

describe('ApiKeyBar key field', () => {
  it('shows and hides the key without losing it', () => {
    render(<Harness apiKey="abc" />)
    expect(keyInput()).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Show key' }))
    expect(keyInput()).toHaveAttribute('type', 'text')
    expect(keyInput()).toHaveValue('abc')
    fireEvent.click(screen.getByRole('button', { name: 'Hide key' }))
    expect(keyInput()).toHaveAttribute('type', 'password')
  })

  it('enables saving only with a key and clears it when the key is cleared', () => {
    render(<Harness />)
    const save = screen.getByRole('checkbox', { name: 'Save for session' })
    expect(save).toBeDisabled()
    expect(screen.getByText(MISSING_API_KEY_MESSAGE)).toBeInTheDocument()

    fireEvent.change(keyInput(), { target: { value: 'abc' } })
    fireEvent.click(save)
    expect(save).toBeChecked()
    expect(screen.queryByText(MISSING_API_KEY_MESSAGE)).not.toBeInTheDocument()

    fireEvent.change(keyInput(), { target: { value: '  ' } })
    expect(save).not.toBeChecked()
    expect(screen.getByRole('link', { name: /Manage keys/ })).toHaveAttribute('href', '/settings')
  })
})

describe('ApiKeyBar Gemini models', () => {
  it('waits for a key and debounces typing before one lookup', async () => {
    mocks.fetchGeminiModels.mockResolvedValue([{ value: 'gemini-a', label: 'A' }])
    render(<Harness provider="gemini" />)
    await wait(1000)
    expect(mocks.fetchGeminiModels).not.toHaveBeenCalled()

    fireEvent.change(keyInput(), { target: { value: 'k1' } })
    await wait(200)
    fireEvent.change(keyInput(), { target: { value: 'k12' } })
    await wait(400)

    expect(mocks.fetchGeminiModels).toHaveBeenCalledTimes(1)
    expect(mocks.fetchGeminiModels).toHaveBeenCalledWith('k12')
    expect(spies.model).toBe('gemini-a')
  })

  it('shows the error with an empty list and clears it on the next key', async () => {
    mocks.fetchGeminiModels.mockRejectedValueOnce(new Error('bad')).mockResolvedValue([])
    render(<Harness provider="gemini" apiKey="bad" />)
    await wait(400)
    expect(screen.getByText(/Could not load Gemini models/)).toBeInTheDocument()
    expect(optionValues('Model')).toEqual([])

    fireEvent.change(keyInput(), { target: { value: 'next' } })
    await wait(400)
    expect(screen.queryByText(/Could not load Gemini models/)).not.toBeInTheDocument()
  })

  it('ignores a late reply after the provider changes', async () => {
    const slow = deferred()
    mocks.fetchGeminiModels.mockReturnValue(slow.promise)
    render(<Harness provider="gemini" apiKey="k" />)
    await wait(400)

    choose('Provider', 'openai')
    expect(select('Model')).toBeEnabled()
    choose('Model', optionValues('Model')[0])
    const picked = spies.model
    await act(async () => slow.resolve([{ value: 'gemini-late', label: 'Late' }]))

    expect(spies.model).toBe(picked)
  })

  it('ignores a late failure for a replaced key', async () => {
    const slow = deferred()
    mocks.fetchGeminiModels
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValue([{ value: 'gemini-new', label: 'New' }])
    render(<Harness provider="gemini" apiKey="old" />)
    await wait(400)

    fireEvent.change(keyInput(), { target: { value: 'new' } })
    await wait(400)
    await act(async () => slow.reject(new Error('old key')))

    expect(screen.queryByText(/Could not load Gemini models/)).not.toBeInTheDocument()
    expect(spies.model).toBe('gemini-new')
  })
})
