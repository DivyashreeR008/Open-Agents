import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const agentState = vi.hoisted(() => ({
  agents: [],
  loading: false,
}))

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({ agents: agentState.agents, loading: agentState.loading }),
}))
vi.mock('../lib/useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import BattleModeSetup from './BattleModeSetup'
import BattleModeArena from './BattleModeArena'
import { BATTLE_EXECUTION_MODE_KEY } from '../lib/battleExecutionMode'

const testAgent = {
  id: 'compare-agent',
  name: 'Compare Agent',
  description: 'Compares outputs across providers',
  category: 'Research',
  outputType: 'text',
  systemPrompt: 'Be concise.',
  inputs: [{ id: 'topic', label: 'Topic', type: 'text', required: true, defaultValue: 'Testing' }],
}

function createDeferredFetch() {
  const calls = []
  const fetchMock = vi.fn((url, options) => {
    let resolve
    let reject
    const promise = new Promise((res, rej) => {
      resolve = res
      reject = rej
    })
    const provider = url.includes('openai.com')
      ? 'openai'
      : url.includes('anthropic.com')
        ? 'anthropic'
        : url.includes('generativelanguage.googleapis.com')
          ? 'gemini'
          : 'openrouter'
    calls.push({ url, provider, options, signal: options?.signal, resolve, reject })
    return promise
  })
  globalThis.fetch = fetchMock
  return { fetchMock, calls }
}

function okResponse(provider, text) {
  if (provider === 'anthropic') {
    return new Response(
      JSON.stringify({ content: [{ text }], usage: { input_tokens: 5, output_tokens: 5 } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }
  if (provider === 'gemini') {
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text }] } }],
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: text } }],
      usage: { prompt_tokens: 5, completion_tokens: 5 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )
}

function errorResponse(status, message) {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderArena(state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/battle/arena', state }]}>
      <Routes>
        <Route path="/battle/arena" element={<BattleModeArena />} />
        <Route path="/battle/setup" element={<BattleModeSetup />} />
      </Routes>
    </MemoryRouter>
  )
}

function renderSetupFlow() {
  return render(
    <MemoryRouter initialEntries={['/battle/setup']}>
      <Routes>
        <Route path="/battle/setup" element={<BattleModeSetup />} />
        <Route path="/battle/arena" element={<BattleModeArena />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  agentState.agents = [testAgent]
  agentState.loading = false
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('BattleMode rate-limit-aware execution modes (mocked fetch)', () => {
  it('defaults to parallel mode, fires configured fetch calls simultaneously, and updates per-side statuses independently', async () => {
    const { fetchMock, calls } = createDeferredFetch()
    renderArena({
      agent: testAgent,
      inputs: { topic: 'Testing' },
      apiKeys: { openai: 'sk-openai-test123', anthropic: 'sk-ant-test123' },
    })

    const modeGroup = screen.getByRole('group', { name: 'Execution mode' })
    expect(within(modeGroup).getByRole('button', { name: 'Parallel' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(within(modeGroup).getByRole('button', { name: 'Sequential' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )

    // Both configured providers fire concurrently without waiting for each other
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(calls.map((c) => c.provider)).toEqual(['openai', 'anthropic'])

    expect(screen.getByTestId('arena-status-openai')).toHaveTextContent('Running')
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Running')
    expect(screen.getByTestId('arena-status-gemini')).toHaveTextContent('Failed')
    expect(screen.getByTestId('arena-status-openrouter')).toHaveTextContent('Failed')

    // Resolving OpenAI updates only OpenAI to Done while Anthropic stays Running
    await act(async () => {
      calls[0].resolve(okResponse('openai', 'OpenAI parallel reply'))
    })
    expect(await screen.findByText('OpenAI parallel reply')).toBeInTheDocument()
    expect(screen.getByTestId('arena-status-openai')).toHaveTextContent('Done')
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Running')

    // Failing Anthropic with 401 updates only Anthropic to Failed while OpenAI stays Done
    await act(async () => {
      calls[1].resolve(errorResponse(401, 'Invalid key'))
    })
    await waitFor(() =>
      expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Failed')
    )
    expect(screen.getByTestId('arena-status-openai')).toHaveTextContent('Done')
  })

  it('persists sequential preference from setup and runs configured providers one after the other via fetch', async () => {
    const { fetchMock, calls } = createDeferredFetch()
    const firstRender = renderSetupFlow()

    fireEvent.click(screen.getByRole('button', { name: /Compare Agent/ }))
    const sequentialBtn = screen.getByRole('button', { name: /Sequential/i })
    expect(sequentialBtn).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(sequentialBtn)
    expect(sequentialBtn).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem(BATTLE_EXECUTION_MODE_KEY)).toBe('sequential')

    // Remount setup to confirm preference persists across visits
    firstRender.unmount()
    renderSetupFlow()
    fireEvent.click(screen.getByRole('button', { name: /Compare Agent/ }))
    expect(screen.getByRole('button', { name: /Sequential/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    )

    fireEvent.change(screen.getByLabelText('OpenAI API Key'), {
      target: { value: 'sk-openai-valid-key-12345' },
    })
    fireEvent.change(screen.getByLabelText('Anthropic API Key'), {
      target: { value: 'sk-ant-valid-key-12345' },
    })
    fireEvent.change(screen.getByLabelText('Gemini API Key'), {
      target: { value: 'AIzaSyValidGeminiKey123456' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Start Battle' }))

    // Only the first configured provider fires initially; others wait in queue
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(calls[0].provider).toBe('openai')
    expect(screen.getByTestId('arena-status-openai')).toHaveTextContent('Running')
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Queued')
    expect(screen.getByTestId('arena-status-gemini')).toHaveTextContent('Queued')
    expect(screen.getByTestId('arena-status-openrouter')).toHaveTextContent('Failed')
    expect(screen.getAllByText('Queued — waiting for previous provider...')).toHaveLength(2)

    // Complete OpenAI -> Anthropic starts
    await act(async () => {
      calls[0].resolve(okResponse('openai', 'OpenAI sequential reply'))
    })
    expect(await screen.findByText('OpenAI sequential reply')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(calls[1].provider).toBe('anthropic')
    expect(screen.getByTestId('arena-status-openai')).toHaveTextContent('Done')
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Running')
    expect(screen.getByTestId('arena-status-gemini')).toHaveTextContent('Queued')

    // Even if Anthropic fails (e.g. 500 or 429 quota), Gemini still proceeds next
    await act(async () => {
      calls[1].resolve(errorResponse(500, 'Upstream error'))
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(calls[2].provider).toBe('gemini')
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Failed')
    expect(screen.getByTestId('arena-status-gemini')).toHaveTextContent('Running')

    await act(async () => {
      calls[2].resolve(okResponse('gemini', 'Gemini sequential reply'))
    })
    expect(await screen.findByText('Gemini sequential reply')).toBeInTheDocument()
    expect(screen.getByTestId('arena-status-gemini')).toHaveTextContent('Done')
  })

  it('aborts active fetch and does not start queued providers if unmounted mid-sequence', async () => {
    localStorage.setItem(BATTLE_EXECUTION_MODE_KEY, 'sequential')
    const { fetchMock, calls } = createDeferredFetch()

    const { unmount } = renderArena({
      agent: testAgent,
      inputs: { topic: 'Testing' },
      apiKeys: { openai: 'sk-openai-test123', anthropic: 'sk-ant-test123' },
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(calls[0].signal.aborted).toBe(false)

    unmount()
    // Teardown runs one tick after unmount so a StrictMode remount can cancel it.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(calls[0].signal.aborted).toBe(true)

    await act(async () => {
      calls[0].reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('dispatches queued providers immediately when switching from sequential to parallel in the arena, and persists preference', async () => {
    localStorage.setItem(BATTLE_EXECUTION_MODE_KEY, 'sequential')
    const { fetchMock, calls } = createDeferredFetch()

    renderArena({
      agent: testAgent,
      inputs: { topic: 'Testing' },
      apiKeys: { openai: 'sk-openai-test123', anthropic: 'sk-ant-test123' },
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Queued')

    const modeGroup = screen.getByRole('group', { name: 'Execution mode' })
    fireEvent.click(within(modeGroup).getByRole('button', { name: 'Parallel' }))

    expect(localStorage.getItem(BATTLE_EXECUTION_MODE_KEY)).toBe('parallel')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(calls[1].provider).toBe('anthropic')
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Running')

    // Switching back to Sequential and clicking Re-run Battle runs sequentially again
    fireEvent.click(within(modeGroup).getByRole('button', { name: 'Sequential' }))
    expect(localStorage.getItem(BATTLE_EXECUTION_MODE_KEY)).toBe('sequential')

    fireEvent.click(screen.getByRole('button', { name: /Re-run Battle/ }))
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(calls[2].provider).toBe('openai')
    expect(screen.getByTestId('arena-status-openai')).toHaveTextContent('Running')
    expect(screen.getByTestId('arena-status-anthropic')).toHaveTextContent('Queued')
  })
})
