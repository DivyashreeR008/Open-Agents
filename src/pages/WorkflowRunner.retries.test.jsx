import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  runAgent: vi.fn(),
  recordAnalyticsRun: vi.fn(),
  incrementUsage: vi.fn(),
  exportWorkflowAsMarkdown: vi.fn(),
}))

const agents = [
  {
    id: 'a1',
    name: 'Researcher',
    category: 'Research',
    provider: 'any',
    systemPrompt: 'Find.',
    outputType: 'text',
  },
]

vi.mock('../lib/llmAdapter', () => ({ runAgent: mocks.runAgent }))
vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents }) }))
vi.mock('../lib/useApiKey', () => ({
  useApiKey: () => ({
    provider: 'openai',
    setProvider: vi.fn(),
    apiKey: 'sk-test',
    setApiKey: vi.fn(),
    saveForSession: false,
    setSaveForSession: vi.fn(),
  }),
}))
vi.mock('../lib/useAnalytics', () => ({ recordAnalyticsRun: mocks.recordAnalyticsRun }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../hooks/useWorkflows', () => ({
  fetchWorkflowById: vi.fn(),
  incrementUsage: mocks.incrementUsage,
}))
vi.mock('../lib/exportMarkdown', () => ({
  exportWorkflowAsMarkdown: mocks.exportWorkflowAsMarkdown,
}))
vi.mock('../components/ApiKeyBar', () => ({ default: () => null }))
vi.mock('../components/OutputRenderer', () => ({
  default: ({ content, agentName }) => (
    <div>
      {agentName}: {content}
    </div>
  ),
}))
vi.mock('../components/RunRating', () => ({ default: () => null }))

import WorkflowRunner from './WorkflowRunner'

function renderPage(state = {}) {
  const workflow = state.workflow ?? { id: 'w1', title: 'Research chain', agents: ['a1'] }
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: '/workflows/w1/run', state: { ...state, workflow } }]}
    >
      <Routes>
        <Route path="/workflows/:id/run" element={<WorkflowRunner />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runAgent.mockReset()
  mocks.incrementUsage.mockResolvedValue(undefined)
})

describe('WorkflowRunner retry trace', () => {
  it('shows the retry attempts on a step that succeeded after retrying', async () => {
    mocks.runAgent.mockResolvedValueOnce({
      content: 'Recovered output',
      duration: 12,
      retries: [
        { attempt: 1, status: 429, delayMs: 500 },
        { attempt: 2, status: 500, delayMs: 1000 },
      ],
    })

    renderPage()
    fireEvent.change(screen.getByLabelText(/Your Input/), { target: { value: 'Start' } })
    fireEvent.click(screen.getByRole('button', { name: /Run Workflow/ }))

    expect(
      await screen.findByText('Workflow complete! All 1 steps finished successfully.')
    ).toBeInTheDocument()
    expect(screen.getByText('Retried 2 times (429, 500)')).toBeInTheDocument()
    expect(screen.getByText('Researcher: Recovered output')).toBeInTheDocument()
  })

  it('shows the retry attempts on a step that failed after retrying', async () => {
    const failure = new Error('Provider timeout')
    failure.retries = [{ attempt: 1, status: 503, delayMs: 500 }]
    mocks.runAgent.mockRejectedValueOnce(failure)

    renderPage()
    fireEvent.change(screen.getByLabelText(/Your Input/), { target: { value: 'Start' } })
    fireEvent.click(screen.getByRole('button', { name: /Run Workflow/ }))

    expect(await screen.findByText('Provider timeout')).toBeInTheDocument()
    expect(screen.getByText('Step failed')).toBeInTheDocument()
    expect(screen.getByText('Retried 1 time (503)')).toBeInTheDocument()
  })

  it('shows nothing extra when the step needed no retries', async () => {
    mocks.runAgent.mockResolvedValueOnce({ content: 'First try', duration: 12, retries: [] })

    renderPage()
    fireEvent.change(screen.getByLabelText(/Your Input/), { target: { value: 'Start' } })
    fireEvent.click(screen.getByRole('button', { name: /Run Workflow/ }))

    expect(
      await screen.findByText('Workflow complete! All 1 steps finished successfully.')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Retried/)).not.toBeInTheDocument()
  })
})
