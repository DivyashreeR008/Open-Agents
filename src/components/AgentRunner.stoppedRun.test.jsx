import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// Stopped runs must be recorded as stopped in history, session spend and
// analytics, and the kept output must be labelled as partial (#4).
// AgentRunner, useHistory, useSessionSpend, analytics and the real
// llmAdapter.streamAgent are live; only presentational children are stubbed.
vi.mock('./ApiKeyBar', () => ({ default: () => null }))
vi.mock('./ApiKeyInfo', () => ({ default: () => null }))
vi.mock('./OutputRenderer', () => ({
  default: ({ content }) => <div data-testid="output">{content}</div>,
}))
vi.mock('./VoiceInput', () => ({ default: () => null }))
vi.mock('./RunRating', () => ({ default: () => null }))
vi.mock('./SuggestedChainPills', () => ({ default: () => null }))
vi.mock('./CostEstimator', () => ({ default: () => null }))
vi.mock('./TokenCounter', () => ({ default: () => null }))
vi.mock('./BatchModeRunner', () => ({ default: () => null }))
vi.mock('./AgentPreviewPanel', () => ({ default: () => null }))
vi.mock('./PromptHistoryPanel', () => ({ default: () => null }))
vi.mock('./ScheduleAgentModal', () => ({ default: () => null }))

import AgentRunner from './AgentRunner'

const agent = {
  id: 'stop-agent',
  name: 'Stop Agent',
  description: 'An agent used in tests',
  category: 'Test',
  provider: 'any',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'You are a test agent.',
  inputs: [{ id: 'text', label: 'Text', type: 'textarea', required: true }],
}

const enc = new TextEncoder()
let requests

function installFakeFetch() {
  requests = []
  globalThis.fetch = vi.fn((_url, init) => {
    const req = { controller: null, closed: false }
    const body = new ReadableStream({
      start(c) {
        req.controller = c
        init.signal?.addEventListener('abort', () => {
          if (!req.closed) {
            req.closed = true
            c.error(new DOMException('The operation was aborted.', 'AbortError'))
          }
        })
      },
    })
    requests.push(req)
    return Promise.resolve({ ok: true, status: 200, body })
  })
}

const push = (text) =>
  requests[0].controller.enqueue(
    enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`)
  )

const finish = () => {
  requests[0].closed = true
  requests[0].controller.enqueue(enc.encode('data: [DONE]\n\n'))
  requests[0].controller.close()
}

const read = (key, fallback) => JSON.parse(localStorage.getItem(key) || fallback)
const history = () => read('OpenAgents_history', '[]')
const spendRuns = () => read('oa_session_spend', '{"runs":[]}').runs
const analytics = () => read('oa_analytics', '[]').filter((e) => e.agentId === agent.id)

async function startRun() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <AgentRunner agent={agent} />
    </MemoryRouter>
  )
  await user.type(screen.getByRole('textbox'), 'some input')
  const run = screen.getByRole('button', { name: /run agent/i })
  await waitFor(() => expect(run).toBeEnabled())
  await user.click(run)
  await waitFor(() => expect(requests).toHaveLength(1))
  return user
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  sessionStorage.setItem(
    'oa_apikey_openai',
    JSON.stringify({ key: 'sk-test', expiresAt: Date.now() + 60_000 })
  )
  installFakeFetch()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AgentRunner: stopped runs (#4)', () => {
  it('records a stopped run as stopped in history, spend and analytics', async () => {
    const user = await startRun()
    await act(async () => {
      push('partial text')
    })
    await user.click(await screen.findByRole('button', { name: /stop/i }))

    await waitFor(() => expect(history()).toHaveLength(1))
    expect(history()[0]).toMatchObject({ output: 'partial text', status: 'stopped' })
    expect(spendRuns()).toHaveLength(1)
    expect(spendRuns()[0].status).toBe('stopped')
    expect(analytics()).toHaveLength(1)
    expect(analytics()[0].status).toBe('stopped')
  })

  it('labels the kept output of a stopped run as partial', async () => {
    const user = await startRun()
    await act(async () => {
      push('partial text')
    })
    await user.click(await screen.findByRole('button', { name: /stop/i }))

    expect(await screen.findByTestId('output')).toHaveTextContent('partial text')
    expect(screen.getByText(/stopped before it finished/i)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(/stopped after/i)).toBeInTheDocument())
  })

  it('records a completed run as successful and does not label it partial', async () => {
    await startRun()
    await act(async () => {
      push('full answer')
      finish()
    })

    expect(await screen.findByTestId('output')).toHaveTextContent('full answer')
    await waitFor(() => expect(history()).toHaveLength(1))
    expect(history()[0].status).toBe('success')
    expect(spendRuns()[0].status).toBe('success')
    expect(analytics()[0].status).toBe('success')
    expect(screen.queryByText(/stopped before it finished/i)).toBeNull()
    expect(screen.queryByText(/stopped after/i)).toBeNull()
  })

  it('clears the partial label when the next run starts', async () => {
    const user = await startRun()
    await act(async () => {
      push('partial text')
    })
    await user.click(await screen.findByRole('button', { name: /stop/i }))
    expect(await screen.findByText(/stopped before it finished/i)).toBeInTheDocument()

    installFakeFetch()
    await user.click(screen.getByRole('button', { name: /run agent/i }))
    await waitFor(() => expect(requests).toHaveLength(1))
    expect(screen.queryByText(/stopped before it finished/i)).toBeNull()
  })
})
