import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  saveGlobalKeys: vi.fn(),
  actualSaveGlobalKeys: null,
  clearAutomationKeys: vi.fn(),
}))

vi.mock('../lib/globalKeys', async (importOriginal) => {
  const actual = await importOriginal()
  mocks.actualSaveGlobalKeys = actual.saveGlobalKeys
  return { ...actual, saveGlobalKeys: (...args) => mocks.saveGlobalKeys(...args) }
})
vi.mock('../lib/automationsService', () => ({ clearAutomationKeys: mocks.clearAutomationKeys }))

import SettingsPage from './SettingsPage'
import { getGlobalKeys } from '../lib/globalKeys'
import { simulateQuotaExceeded, simulateStorageDisabled } from '../test/storageFailures'

function renderSettings() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.clearAllMocks()
  mocks.saveGlobalKeys.mockImplementation((...args) => mocks.actualSaveGlobalKeys(...args))
  mocks.clearAutomationKeys.mockResolvedValue(0)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Settings feedback and storage handling', () => {
  it('sets and clears the default provider, then removes timed feedback', () => {
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai', anthropic: 'sk-anthropic' })
    renderSettings()

    const defaultSelect = screen.getByLabelText('Default provider')
    fireEvent.change(defaultSelect, { target: { value: 'openai' } })
    expect(screen.getByRole('status')).toHaveTextContent('Default provider set to OpenAI.')
    expect(getGlobalKeys().defaultProvider).toBe('openai')

    fireEvent.change(defaultSelect, { target: { value: '' } })
    expect(screen.getByRole('status')).toHaveTextContent('Default provider cleared.')
    expect(getGlobalKeys().defaultProvider).toBe('')
    expect(clearSpy).toHaveBeenCalled()

    const timers = timeoutSpy.mock.calls.filter((call) => call[1] === 5000)
    expect(timers.length).toBeGreaterThan(0)
    expect(screen.getByText('Default provider cleared.', { selector: 'span' })).toBeInTheDocument()
    act(() => timers.at(-1)[0]())
    expect(
      screen.queryByText('Default provider cleared.', { selector: 'span' })
    ).not.toBeInTheDocument()
  })

  it('clears the default preference and reports one scheduled job copy', async () => {
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai', defaultProvider: 'openai' })
    mocks.clearAutomationKeys.mockResolvedValue(1)
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Clear OpenAI key' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear OpenAI key' }))

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Key and 1 scheduled job copy cleared.')
    )
    expect(
      screen.getByText('Save at least one API key above to set a default provider.')
    ).toBeInTheDocument()
    expect(getGlobalKeys().defaultProvider).toBe('')
  })

  it('reports a save exception instead of a success message', () => {
    mocks.saveGlobalKeys.mockImplementation(() => {
      throw new Error('storage denied')
    })
    renderSettings()

    fireEvent.change(screen.getByLabelText('OpenAI API key'), {
      target: { value: 'sk-openai' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'Keys could not be saved. Check that browser storage is available and try again.'
    )
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('explains blocked storage when the page loads', () => {
    simulateStorageDisabled()
    renderSettings()

    expect(screen.getByRole('alert')).toHaveTextContent(
      'API keys cannot be saved because browser storage is unavailable or full. Allow site data for this page or free up space, then reload. You can still enter a key for a single run on an agent page.'
    )
  })

  it('reports a total save failure instead of a success message', () => {
    simulateQuotaExceeded()
    renderSettings()

    fireEvent.change(screen.getByLabelText('OpenAI API key'), {
      target: { value: 'sk-openai' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'Keys could not be saved because browser storage is unavailable or full. Skipped empty fields: Anthropic, Google Gemini, OpenRouter. Allow site data for this page or free up space, then try again.'
    )
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('reports which keys were stored when only one write fails', () => {
    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (this === sessionStorage && key === 'OpenAgents_anthropic_key') {
        throw new Error('QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    })
    renderSettings()

    fireEvent.change(screen.getByLabelText('OpenAI API key'), {
      target: { value: 'sk-openai' },
    })
    fireEvent.change(screen.getByLabelText('Anthropic API key'), {
      target: { value: 'sk-ant' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved keys for OpenAI. Could not save keys for Anthropic because browser storage is unavailable or full. Skipped empty fields: Google Gemini, OpenRouter. Allow site data for this page or free up space, then try again.'
    )
    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(getGlobalKeys()).toMatchObject({ openai: 'sk-openai', anthropic: '' })
  })

  it('reports a rejected scheduled-job cleanup after clearing one key', async () => {
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai' })
    mocks.clearAutomationKeys.mockRejectedValue(new Error('jobs unavailable'))
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Clear OpenAI key' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear OpenAI key' }))

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Key cleared, but scheduled job credentials could not be removed.'
      )
    )
  })

  it('reports a rejected scheduled-job cleanup after clearing all keys', async () => {
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai', defaultProvider: 'openai' })
    mocks.clearAutomationKeys.mockRejectedValue(new Error('jobs unavailable'))
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Clear All Keys' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear all' }))

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'All saved keys cleared, but scheduled job credentials could not be removed.'
      )
    )
  })

  it('warns on mount when localStorage is unavailable while sessionStorage works', () => {
    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (this === localStorage) {
        throw new Error('localStorage disabled')
      }
      return originalSetItem.call(this, key, value)
    })

    renderSettings()

    expect(screen.getByRole('alert')).toHaveTextContent(
      'API keys can be saved for this tab, but the default provider preference cannot be saved because local storage is unavailable or full.'
    )
  })

  it('reports partial failure when keys save to sessionStorage but defaultProvider fails localStorage write', () => {
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai', defaultProvider: 'openai' })
    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (this === localStorage && key === 'OpenAgents_default_provider') {
        throw new Error('QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    })

    renderSettings()

    fireEvent.change(screen.getByLabelText('Anthropic API key'), {
      target: { value: 'sk-ant-new' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved keys for OpenAI, Anthropic. The default provider preference could not be saved. Skipped empty fields: Google Gemini, OpenRouter. Allow site data for this page or free up space, then try again.'
    )
  })

  it('reverts default provider selection and shows an error when saving the preference fails', () => {
    mocks.actualSaveGlobalKeys({
      openai: 'sk-openai',
      anthropic: 'sk-ant',
      defaultProvider: 'openai',
    })
    renderSettings()

    const defaultSelect = screen.getByLabelText('Default provider')
    expect(defaultSelect).toHaveValue('openai')

    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (this === localStorage) {
        throw new Error('QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    })

    fireEvent.change(defaultSelect, { target: { value: 'anthropic' } })

    expect(defaultSelect).toHaveValue('openai')
    expect(getGlobalKeys().defaultProvider).toBe('openai')
    expect(screen.getByRole('status')).toHaveTextContent(
      'The default provider preference could not be saved because browser storage is unavailable or full. Allow site data for this page or free up space, then try again.'
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'API keys can be saved for this tab, but the default provider preference cannot be saved because local storage is unavailable or full.'
    )
  })

  it('masks saved keys with a saved placeholder and toggles visibility per provider independently', () => {
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai-saved' })
    renderSettings()

    const openaiInput = screen.getByLabelText('OpenAI API key')
    const anthropicInput = screen.getByLabelText('Anthropic API key')
    const openaiToggle = screen.getByRole('button', { name: 'Show OpenAI API key' })

    expect(openaiInput).toHaveValue('sk-openai-saved')
    expect(openaiInput).toHaveAttribute('type', 'password')
    expect(openaiInput).toHaveAttribute('placeholder', '••••••••••••••••••••••••')
    expect(anthropicInput).toHaveAttribute('type', 'password')
    expect(anthropicInput).toHaveAttribute('placeholder', 'sk-ant-...')

    fireEvent.click(openaiToggle)

    expect(openaiInput).toHaveAttribute('type', 'text')
    expect(openaiToggle).toHaveAttribute('aria-pressed', 'true')
    expect(anthropicInput).toHaveAttribute('type', 'password')

    fireEvent.click(openaiToggle)

    expect(openaiInput).toHaveAttribute('type', 'password')
    expect(openaiToggle).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps an unrelated default provider when clearing a different provider key', async () => {
    mocks.actualSaveGlobalKeys({
      openai: 'sk-openai',
      anthropic: 'sk-anthropic',
      defaultProvider: 'anthropic',
    })
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Clear OpenAI key' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear OpenAI key' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Key cleared.'))
    expect(screen.getByLabelText('Default provider')).toHaveValue('anthropic')
    expect(getGlobalKeys()).toMatchObject({
      openai: '',
      anthropic: 'sk-anthropic',
      defaultProvider: 'anthropic',
    })
  })

  it('reverts default provider to empty when saving the first preference fails', () => {
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai' })
    renderSettings()

    const defaultSelect = screen.getByLabelText('Default provider')
    expect(defaultSelect).toHaveValue('')

    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (this === localStorage) {
        throw new Error('QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    })

    fireEvent.change(defaultSelect, { target: { value: 'openai' } })

    expect(defaultSelect).toHaveValue('')
    expect(getGlobalKeys().defaultProvider).toBe('')
    expect(screen.getByRole('status')).toHaveTextContent(
      'The default provider preference could not be saved because browser storage is unavailable or full.'
    )
  })

  it('handles an empty or undefined return from saveGlobalKeys safely', () => {
    mocks.saveGlobalKeys.mockReturnValue(undefined)
    renderSettings()

    fireEvent.change(screen.getByLabelText('OpenAI API key'), {
      target: { value: 'sk-openai' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'No keys were saved. Enter a key for at least one provider.'
    )
  })

  it('keeps the clear-all confirmation open for non-Escape keys and cleans up pending timer on unmount', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    mocks.actualSaveGlobalKeys({ openai: 'sk-openai' })
    const { unmount } = renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear All Keys' }))

    const confirm = screen.getByRole('button', { name: 'Yes, clear all' })
    fireEvent.keyDown(confirm, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Yes, clear all' })).toBeInTheDocument()

    unmount()
    expect(clearSpy).toHaveBeenCalled()
  })
})
