import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// Output that ended because of a limit or filter must be marked as incomplete
// in the runner and in saved history, with a way to regenerate it (#34).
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
  id: 'cut-agent',
  name: 'Cut Agent',
  description: 'An agent used in tests',
  category: 'Test',
  provider: 'any',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'You are a test agent.',
  inputs: [{ id: 'text', label: 'Text', type: 'textarea', required: true }],
}

const enc = new TextEncoder()
let finishReasons

function installFakeFetch(reasons) {
  finishReasons = [...reasons]
  globalThis.fetch = vi.fn(async () => {
    const reason = finishReasons.shift()
    const lines = [
      { choices: [{ delta: { content: `answer ending with ${reason}` } }] },
      { choices: [{ delta: {}, finish_reason: reason }] },
    ].map((event) => `data: ${JSON.stringify(event)}\n\n`)
    const body = new ReadableStream({
      start(c) {
        lines.forEach((line) => c.enqueue(enc.encode(line)))
        c.enqueue(enc.encode('data: [DONE]\n\n'))
        c.close()
      },
    })
    return { ok: true, status: 200, body }
  })
}

const history = () => JSON.parse(localStorage.getItem('OpenAgents_history') || '[]')

async function runOnce() {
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
  await screen.findByTestId('output')
  return user
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  sessionStorage.setItem(
    'oa_apikey_openai',
    JSON.stringify({ key: 'sk-test', expiresAt: Date.now() + 60_000 })
  )
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AgentRunner: truncated output (#34)', () => {
  it('marks output cut off at the length limit and saves the reason in history', async () => {
    installFakeFetch(['length'])
    await runOnce()

    expect(screen.getByTestId('output')).toHaveTextContent('answer ending with length')
    expect(screen.getByText(/reached the output length limit/i)).toBeInTheDocument()
    await waitFor(() => expect(history()).toHaveLength(1))
    expect(history()[0].finishReason).toBe('length')
  })

  it('marks output stopped by a content filter', async () => {
    installFakeFetch(['content_filter'])
    await runOnce()

    expect(screen.getByText(/content filter stopped this response/i)).toBeInTheDocument()
    await waitFor(() => expect(history()[0]?.finishReason).toBe('content_filter'))
  })

  it('does not mark output that finished normally', async () => {
    installFakeFetch(['stop'])
    await runOnce()

    await waitFor(() => expect(history()).toHaveLength(1))
    expect(history()[0].finishReason).toBe('stop')
    expect(screen.queryByRole('button', { name: /regenerate/i })).toBeNull()
    expect(screen.queryByText(/incomplete/i)).toBeNull()
  })

  it('offers Regenerate, which runs again and clears the mark when it finishes', async () => {
    installFakeFetch(['length', 'stop'])
    const user = await runOnce()

    await user.click(screen.getByRole('button', { name: /regenerate/i }))
    await waitFor(() =>
      expect(screen.getByTestId('output')).toHaveTextContent('answer ending with stop')
    )
    expect(globalThis.fetch).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/reached the output length limit/i)).toBeNull()
  })
})
