import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// The provider and model a run actually uses must match what the runner
// shows: before the run, in "Try Different Model", and next to the result (#3).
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

const makeAgent = (overrides) => ({
  id: 'switch-agent',
  name: 'Switch Agent',
  description: 'An agent used in tests',
  category: 'Test',
  provider: 'any',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'You are a test agent.',
  inputs: [{ id: 'text', label: 'Text', type: 'textarea', required: true }],
  ...overrides,
})

const enc = new TextEncoder()
let requests

function streamFor(url) {
  if (url.includes('anthropic.com')) {
    return [
      `data: ${JSON.stringify({ type: 'content_block_delta', delta: { text: 'from claude' } })}`,
      `data: ${JSON.stringify({ type: 'message_stop' })}`,
    ]
  }
  if (url.includes('generativelanguage')) {
    return [
      `data: ${JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'from gemini' }] }, finishReason: 'STOP' }],
      })}`,
    ]
  }
  return [
    `data: ${JSON.stringify({ choices: [{ delta: { content: 'from gpt' } }] })}`,
    'data: [DONE]',
  ]
}

function installFakeFetch({ geminiModels = [] } = {}) {
  requests = []
  globalThis.fetch = vi.fn(async (url, init) => {
    if (url.includes('/v1beta/models?key=')) {
      return { ok: true, status: 200, json: async () => ({ models: geminiModels }) }
    }
    requests.push({ url, body: JSON.parse(init.body) })
    const body = new ReadableStream({
      start(c) {
        streamFor(url).forEach((line) => c.enqueue(enc.encode(`${line}\n\n`)))
        c.close()
      },
    })
    return { ok: true, status: 200, body }
  })
}

const wrap = (key) => JSON.stringify({ key, expiresAt: Date.now() + 60_000 })

function renderRunner(agent) {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <AgentRunner agent={agent} />
    </MemoryRouter>
  )
  return user
}

async function runOnce(user) {
  await user.type(screen.getByRole('textbox', { name: 'Text' }), 'some input')
  const run = screen.getByRole('button', { name: /run agent/i })
  await waitFor(() => expect(run).toBeEnabled())
  await user.click(run)
  await screen.findByTestId('output')
}

// The API key bar has its own Provider and Model selects; the switcher's
// selects come after them in the page.
async function openSwitcherSelect(user, label) {
  await user.click(screen.getAllByRole('button', { name: label }).at(-1))
  const listbox = await screen.findByRole('listbox', { name: label })
  return within(listbox).getAllByRole('option')
}

const names = (options) => options.map((option) => option.textContent.trim())

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  sessionStorage.setItem('oa_apikey_openai', wrap('sk-test-openai'))
  sessionStorage.setItem('oa_apikey_anthropic', wrap('sk-ant-test'))
  sessionStorage.setItem('oa_apikey_gemini', wrap('AIza-test'))
  installFakeFetch()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AgentRunner: Try Different Model (#3)', () => {
  it('only offers the provider a fixed-provider agent can run on, and says why', async () => {
    const user = renderRunner(makeAgent({ provider: 'anthropic' }))
    await runOnce(user)
    expect(requests[0].url).toContain('api.anthropic.com')

    await user.click(screen.getByRole('button', { name: /try different model/i }))
    expect(names(await openSwitcherSelect(user, 'Provider'))).toEqual(['Anthropic'])
    expect(screen.getByText(/only runs on Anthropic/i)).toBeInTheDocument()
  })

  it('runs a cross-provider choice on the chosen provider and model and shows them', async () => {
    const user = renderRunner(makeAgent())
    await runOnce(user)
    expect(screen.getByText('Generated with OpenAI · gpt-4o')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /try different model/i }))
    const providers = await openSwitcherSelect(user, 'Provider')
    await user.click(providers.find((option) => option.textContent.trim() === 'Anthropic'))
    const models = await openSwitcherSelect(user, 'Model')
    await user.click(models.find((option) => option.textContent.trim() === 'Claude 3 Opus'))
    expect(screen.getByText('Next run: Anthropic · claude-3-opus-20240229')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /run again/i }))
    await waitFor(() => expect(requests).toHaveLength(2))
    expect(requests[1].url).toContain('api.anthropic.com')
    expect(requests[1].body.model).toBe('claude-3-opus-20240229')
    expect(
      await screen.findByText('Generated with Anthropic · claude-3-opus-20240229')
    ).toBeInTheDocument()
  })

  it('explains before the run when the selected model will not be used', async () => {
    installFakeFetch({
      geminiModels: [
        {
          name: 'models/gemini-exp-1206',
          displayName: 'Gemini Experimental',
          supportedGenerationMethods: ['generateContent'],
        },
      ],
    })
    const user = renderRunner(makeAgent({ provider: 'gemini' }))

    // The live Gemini model list selects a model the run cannot use as-is.
    expect(
      await screen.findByText(
        /gemini-exp-1206 is not available for Gemini runs of this agent, so this run will use gemini-2\.5-flash/i
      )
    ).toBeInTheDocument()

    await runOnce(user)
    expect(requests[0].url).toContain('models/gemini-2.5-flash:streamGenerateContent')
    expect(screen.getByText('Generated with Gemini · gemini-2.5-flash')).toBeInTheDocument()
  })
})
