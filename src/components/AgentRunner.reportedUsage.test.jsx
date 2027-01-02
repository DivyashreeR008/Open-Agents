import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { readStoredList } from '../test/storageTestHelpers'

// Token usage a provider reports while streaming must be used for spend and
// history, and estimates must stay labelled as estimates (#35).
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
  id: 'usage-agent',
  name: 'Usage Agent',
  description: 'An agent used in tests',
  category: 'Test',
  provider: 'any',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'You are a test agent.',
  inputs: [{ id: 'text', label: 'Text', type: 'textarea', required: true }],
}

const enc = new TextEncoder()

function installFakeFetch(usage) {
  globalThis.fetch = vi.fn(async () => {
    const events = [
      { choices: [{ delta: { content: 'twelve chars' } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
      ...(usage ? [{ choices: [], usage }] : []),
    ]
    const body = new ReadableStream({
      start(c) {
        events.forEach((event) => c.enqueue(enc.encode(`data: ${JSON.stringify(event)}\n\n`)))
        c.enqueue(enc.encode('data: [DONE]\n\n'))
        c.close()
      },
    })
    return { ok: true, status: 200, body }
  })
}

const spendRuns = () => JSON.parse(localStorage.getItem('oa_session_spend') || '{"runs":[]}').runs
const history = () => readStoredList('OpenAgents_history')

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
  await waitFor(() => expect(spendRuns()).toHaveLength(1))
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

describe('AgentRunner: reported token usage (#35)', () => {
  it('records the usage the provider reported for spend and history', async () => {
    installFakeFetch({ prompt_tokens: 1234, completion_tokens: 567 })
    await runOnce()

    expect(JSON.parse(globalThis.fetch.mock.calls[0][1].body).stream_options).toEqual({
      include_usage: true,
    })
    expect(spendRuns()[0]).toMatchObject({
      model: 'gpt-4o',
      inputTokens: 1234,
      outputTokens: 567,
      usageSource: 'reported',
    })
    expect(spendRuns()[0].totalCost).toBeGreaterThan(0)
    expect(history()[0].usage).toEqual({
      inputTokens: 1234,
      outputTokens: 567,
      source: 'reported',
    })

    const analytics = readStoredList('oa_analytics')
    expect(analytics).toHaveLength(1)
    expect(spendRuns()[0].runId).toBe(history()[0].id)
    expect(analytics[0].id).toBe(spendRuns()[0].runId)
    expect(analytics[0]).toMatchObject({
      inputTokens: spendRuns()[0].inputTokens,
      outputTokens: spendRuns()[0].outputTokens,
      inputCost: spendRuns()[0].inputCost,
      outputCost: spendRuns()[0].outputCost,
      totalCost: spendRuns()[0].totalCost,
      costProvenance: spendRuns()[0].costProvenance,
      usageSource: 'reported',
    })
  })

  it('falls back to a labelled estimate when the provider reports no usage', async () => {
    installFakeFetch(null)
    await runOnce()

    // 'twelve chars' is 12 characters, about 3 tokens.
    expect(spendRuns()[0]).toMatchObject({ outputTokens: 3, usageSource: 'estimated' })
    expect(history()[0].usage).toMatchObject({ outputTokens: 3, source: 'estimated' })
  })
})
