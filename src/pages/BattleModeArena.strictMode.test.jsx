import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../lib/llmAdapter', () => ({ runAgent: vi.fn() }))
vi.mock('../lib/useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import { runAgent } from '../lib/llmAdapter'
import { recordAnalyticsRun } from '../lib/useAnalytics'
import BattleModeArena from './BattleModeArena'

const agent = {
  id: 'strict-agent',
  name: 'Strict Agent',
  category: 'Research',
  outputType: 'text',
  systemPrompt: 'Be precise.',
  inputs: [{ id: 'topic', label: 'Topic' }],
}

const apiKeys = {
  openai: 'sk-o',
  anthropic: 'sk-a',
  gemini: 'sk-g',
  openrouter: 'sk-r',
}

function renderArena({ executionMode = 'parallel', strict = true } = {}) {
  const tree = (
    <MemoryRouter
      initialEntries={[
        {
          pathname: '/battle/arena',
          state: { agent, inputs: { topic: 'AI safety' }, apiKeys, executionMode },
        },
      ]}
    >
      <Routes>
        <Route path="/battle/arena" element={<BattleModeArena />} />
      </Routes>
    </MemoryRouter>
  )
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree)
}

function callsFor(provider) {
  return runAgent.mock.calls.filter(([params]) => params.provider === provider)
}

// A request that stays open until its signal aborts, like fetch.
function pendingUntilAborted(_params, { signal } = {}) {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () =>
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    )
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('BattleModeArena under StrictMode', () => {
  it('contacts each provider exactly once in parallel mode', async () => {
    runAgent.mockResolvedValue({ content: 'answer', duration: 100 })
    renderArena()

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Pick Winner' })).toHaveLength(4)
    )
    for (const provider of Object.keys(apiKeys)) {
      expect(callsFor(provider)).toHaveLength(1)
    }
    expect(runAgent).toHaveBeenCalledTimes(4)
    expect(recordAnalyticsRun).toHaveBeenCalledTimes(4)
  })

  it('does not abort the requests it keeps when StrictMode remounts', async () => {
    runAgent.mockImplementation(pendingUntilAborted)
    renderArena()

    await waitFor(() => expect(runAgent).toHaveBeenCalledTimes(4))
    // Let any deferred cleanup run.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    expect(runAgent).toHaveBeenCalledTimes(4)
    for (const [, options] of runAgent.mock.calls) {
      expect(options.signal.aborted).toBe(false)
    }
  })

  it('contacts each provider exactly once in sequential mode', async () => {
    runAgent.mockResolvedValue({ content: 'answer', duration: 100 })
    renderArena({ executionMode: 'sequential' })

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Pick Winner' })).toHaveLength(4)
    )
    expect(runAgent).toHaveBeenCalledTimes(4)
    for (const provider of Object.keys(apiKeys)) {
      expect(callsFor(provider)).toHaveLength(1)
    }
  })

  it('still aborts every pending request on a real unmount', async () => {
    runAgent.mockImplementation(pendingUntilAborted)
    const { unmount } = renderArena()
    await waitFor(() => expect(runAgent).toHaveBeenCalledTimes(4))
    const signals = runAgent.mock.calls.map(([, options]) => options.signal)

    unmount()
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    expect(signals.every((signal) => signal.aborted)).toBe(true)
  })

  it('retries one panel without relaunching the others', async () => {
    runAgent.mockImplementation(({ provider }) =>
      provider === 'gemini'
        ? Promise.reject(new Error('Gemini overloaded'))
        : Promise.resolve({ content: `${provider} answer`, duration: 100 })
    )
    renderArena()

    const retry = await screen.findByRole('button', { name: /Retry Gemini/i })
    runAgent.mockImplementation(({ provider }) =>
      Promise.resolve({ content: `${provider} answer`, duration: 100 })
    )
    fireEvent.click(retry)

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Pick Winner' })).toHaveLength(4)
    )
    expect(callsFor('gemini')).toHaveLength(2)
    expect(callsFor('openai')).toHaveLength(1)
    expect(callsFor('anthropic')).toHaveLength(1)
    expect(callsFor('openrouter')).toHaveLength(1)
  })
})
