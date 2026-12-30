import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

vi.mock('../lib/llmAdapter', () => ({ runAgent: vi.fn() }))
vi.mock('../lib/useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import { runAgent } from '../lib/llmAdapter'
import { BATTLE_RESULTS_KEY } from '../lib/battleResults'
import ScrollRestoration from '../components/ScrollRestoration'
import BattleModeArena from './BattleModeArena'
import BattleModeWinner from './BattleModeWinner'

const agent = {
  id: 'debate-agent',
  name: 'Debate Agent',
  outputType: 'text',
  systemPrompt: 'SYSTEM-PROMPT-TEXT',
  inputs: [{ id: 'topic', label: 'Topic' }],
}
const state = {
  agent,
  inputs: { topic: 'INPUT-TEXT' },
  apiKeys: { openai: 'KEY-O', anthropic: 'KEY-A', gemini: 'KEY-G', openrouter: 'KEY-R' },
}

let current
let go
function LocationProbe() {
  current = useLocation()
  go = useNavigate()
  return null
}

function renderAt(entry, { strict = false } = {}) {
  const tree = (
    <MemoryRouter initialEntries={[entry]}>
      <ScrollRestoration />
      <LocationProbe />
      <Routes>
        <Route path="/battle/arena" element={<BattleModeArena />} />
        <Route path="/battle/winner" element={<BattleModeWinner />} />
        <Route path="/battle/setup" element={<div>Battle setup</div>} />
      </Routes>
    </MemoryRouter>
  )
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree)
}

const stored = () => JSON.parse(localStorage.getItem(BATTLE_RESULTS_KEY))

async function finishBattle(options) {
  const page = renderAt({ pathname: '/battle/arena', state }, options)
  await waitFor(() => expect(current.search).toMatch(/^\?battle=.+/))
  const url = current.pathname + current.search
  page.unmount()
  runAgent.mockClear()
  return { url, search: current.search }
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  runAgent.mockImplementation(({ provider }) =>
    Promise.resolve({ content: `${provider} answer`, duration: 1200 })
  )
  window.scrollTo = vi.fn()
})
afterEach(() => vi.restoreAllMocks())

describe('battle persistence', () => {
  it('stores a finished battle without secrets and puts its id in the URL', async () => {
    await finishBattle()
    expect(stored()).toHaveLength(1)
    expect(stored()[0].results.gemini.content).toBe('gemini answer')
    expect(localStorage.getItem(BATTLE_RESULTS_KEY)).not.toMatch(
      /KEY-[OAGR]|INPUT-TEXT|SYSTEM-PROMPT-TEXT/
    )
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('saves once under StrictMode', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    await finishBattle({ strict: true })
    expect(setItem.mock.calls.filter(([key]) => key === BATTLE_RESULTS_KEY)).toHaveLength(1)
    expect(stored()[0].results.openai.status).toBe('done')
  })

  it('does not save when every provider failed', async () => {
    runAgent.mockRejectedValue(new Error('nope'))
    renderAt({ pathname: '/battle/arena', state })
    expect(await screen.findAllByText('nope')).toHaveLength(4)
    expect(localStorage.getItem(BATTLE_RESULTS_KEY)).toBeNull()
    expect(current.search).toBe('')
  })

  it('restores with the original state without any request, and re-run overwrites', async () => {
    const { search } = await finishBattle()
    renderAt({ pathname: '/battle/arena', search, state })
    expect(screen.getByText('openai answer')).toBeInTheDocument()
    expect(screen.getByText(/Saved results for/)).toBeInTheDocument()
    expect(runAgent).not.toHaveBeenCalled()

    runAgent.mockResolvedValue({ content: 'second run', duration: 5 })
    fireEvent.click(screen.getByRole('button', { name: 'Re-run Battle' }))
    await waitFor(() => expect(stored()[0].results.openai.content).toBe('second run'))
    expect(stored()).toHaveLength(1)
    expect(current.search).toBe(search)
    expect(runAgent).toHaveBeenCalledTimes(4)
  })

  it('changes the mode of a restored battle without starting a run', async () => {
    const { search } = await finishBattle()
    renderAt({ pathname: '/battle/arena', search, state })
    fireEvent.click(screen.getByRole('button', { name: 'Sequential' }))
    fireEvent.click(screen.getByRole('button', { name: 'Parallel' }))
    expect(runAgent).not.toHaveBeenCalled()
    expect(screen.getByText('openai answer')).toBeInTheDocument()
  })

  it('stops a sequential re-run of a restored battle when the page is left', async () => {
    const { search } = await finishBattle()
    const page = renderAt({
      pathname: '/battle/arena',
      search,
      state: { ...state, executionMode: 'sequential' },
    })
    let finishFirst
    runAgent.mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
    fireEvent.click(screen.getByRole('button', { name: 'Re-run Battle' }))
    expect(runAgent).toHaveBeenCalledTimes(1)
    const { signal } = runAgent.mock.calls[0][1]
    page.unmount()
    expect(signal.aborted).toBe(true)
    await act(async () => finishFirst({ content: 'late', duration: 1 }))
    expect(runAgent).toHaveBeenCalledTimes(1)
  })

  it('follows the URL from one saved battle to another', async () => {
    const first = await finishBattle()
    runAgent.mockResolvedValue({ content: 'other battle', duration: 5 })
    const second = await finishBattle()
    renderAt(second.url)
    expect(screen.getAllByText('other battle')).toHaveLength(4)
    act(() => go(first.url))
    expect(screen.getByText('openai answer')).toBeInTheDocument()
    expect(runAgent).not.toHaveBeenCalled()
  })

  it('restores without state as read only', async () => {
    const { url } = await finishBattle()
    renderAt(url)
    expect(screen.getByText('anthropic answer')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Re-run Battle' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Execution mode' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Retry/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Prompt Comparison Viewer')).not.toBeInTheDocument()
    expect(runAgent).not.toHaveBeenCalled()
  })

  it('fills providers missing from an older entry', async () => {
    const { url } = await finishBattle()
    const entries = stored()
    delete entries[0].results.openrouter
    localStorage.setItem(BATTLE_RESULTS_KEY, JSON.stringify(entries))
    renderAt(url)
    expect(screen.getByText('No saved result for this provider.')).toBeInTheDocument()
  })

  it('shows the unavailable message for an unknown id and starts nothing', () => {
    renderAt({ pathname: '/battle/arena', search: '?battle=missing', state })
    expect(
      screen.getByRole('heading', { name: 'This battle is no longer available' })
    ).toBeInTheDocument()
    expect(runAgent).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Start a new battle' }))
    expect(screen.getByText('Battle setup')).toBeInTheDocument()
  })

  it('carries the id to the winner page, which restores without state', async () => {
    const { url } = await finishBattle()
    const arena = renderAt(url)
    const pane = screen.getByRole('region', { name: 'Claude Sonnet' })
    fireEvent.click(within(pane).getByRole('button', { name: 'Pick Winner' }))
    const winnerUrl = current.pathname + current.search
    expect(winnerUrl).toMatch(/^\/battle\/winner\?battle=.+&provider=anthropic$/)
    arena.unmount()

    renderAt(winnerUrl)
    expect(screen.getByText('anthropic answer')).toBeInTheDocument()
    expect(screen.getByText('Claude Sonnet')).toBeInTheDocument()
    expect(screen.getByText(/Agent: Debate Agent/)).toHaveTextContent('1.2s')
  })

  it('shows the unavailable message on the winner page for an unknown id', () => {
    renderAt('/battle/winner?battle=missing&provider=openai')
    expect(
      screen.getByRole('heading', { name: 'This battle is no longer available' })
    ).toBeInTheDocument()
  })

  it('says so when the battle cannot be saved and leaves the URL alone', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    renderAt({ pathname: '/battle/arena', state })
    expect(await screen.findByRole('status', { name: 'Battle not saved' })).toHaveTextContent(
      'lost on reload'
    )
    expect(current.search).toBe('')
  })
})
