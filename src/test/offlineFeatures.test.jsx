import { render, screen } from '@testing-library/react'
import { renderHook, act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchGeminiModels, runAgent, streamAgent } from '../lib/llmAdapter'
import ErrorBoundary from '../components/ErrorBoundary'
import { useScheduler } from '../lib/useScheduler'

describe('Offline handling across network-dependent features', () => {
  const originalOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine')

  function setNavigatorOnline(value) {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => value,
    })
  }

  beforeEach(() => {
    setNavigatorOnline(true)
    localStorage.clear()
    sessionStorage.clear()
  })

  afterEach(() => {
    if (originalOnLine) {
      Object.defineProperty(navigator, 'onLine', originalOnLine)
    }
    vi.restoreAllMocks()
  })

  it('fails fast with clear offline messages in llmAdapter when navigator.onLine is false', async () => {
    setNavigatorOnline(false)

    await expect(
      runAgent({
        provider: 'openai',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test-123',
        systemPrompt: 'sys',
        userMessage: 'hi',
      })
    ).rejects.toThrow(/you are offline/i)

    await expect(
      streamAgent({
        provider: 'openai',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test-123',
        systemPrompt: 'sys',
        userMessage: 'hi',
        onChunk: vi.fn(),
      })
    ).rejects.toThrow(/you are offline/i)

    await expect(fetchGeminiModels('AIza-test')).rejects.toThrow(/you are offline/i)
  })

  it('wraps fetch network errors cleanly in fetchGeminiModels', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(fetchGeminiModels('AIza-test')).rejects.toThrow(/check your internet connection/i)
  })

  it('shows offline-friendly chunk failure UI in ErrorBoundary', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function BrokenChunk() {
      throw new TypeError('Failed to fetch dynamically imported module: /assets/HomePage-123.js')
    }

    render(
      <ErrorBoundary>
        <BrokenChunk />
      </ErrorBoundary>
    )

    expect(screen.getByText('Page resource unavailable offline')).toBeInTheDocument()
    expect(screen.getByText(/not cached locally/i)).toBeInTheDocument()
    spy.mockRestore()
  })

  it('does not pretend scheduled jobs succeeded when run offline in useScheduler', async () => {
    setNavigatorOnline(false)
    const { result } = renderHook(() => useScheduler({ autoRun: false }))

    let job
    act(() => {
      job = result.current.addJob({
        agentId: 'test-agent',
        agentName: 'Test Agent',
        agentDefinition: { id: 'test-agent', provider: 'openai', systemPrompt: 'hi', inputs: [] },
        inputs: {},
        provider: 'openai',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test',
        schedule: 'daily',
        label: 'Daily Test',
      })
    })

    let runResult
    await act(async () => {
      runResult = await result.current.runJob(job)
    })

    expect(runResult.error).toMatch(/skipped while offline/i)
    expect(runResult.output).toBe('')
  })
})
