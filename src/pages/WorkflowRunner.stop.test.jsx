import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  {
    id: 'a2',
    name: 'Writer',
    category: 'Writing',
    provider: 'any',
    systemPrompt: 'Write.',
    outputType: 'text',
  },
  {
    id: 'a3',
    name: 'Editor',
    category: 'Writing',
    provider: 'any',
    systemPrompt: 'Edit.',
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
  const workflow = state.workflow ?? {
    id: 'w1',
    title: 'Research chain',
    agents: ['a1', 'a2', 'a3'],
  }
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

// A request that only settles when its signal aborts, like fetch does.
function pendingUntilAborted(_params, { signal } = {}) {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () =>
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    )
  })
}

function startRun() {
  fireEvent.change(screen.getByLabelText(/Your Input/), { target: { value: 'Start' } })
  fireEvent.click(screen.getByRole('button', { name: /Run Workflow/ }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runAgent.mockReset()
  mocks.incrementUsage.mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
})

describe('WorkflowRunner stop', () => {
  it('offers a stop action only while the chain is running', async () => {
    mocks.runAgent.mockImplementation(pendingUntilAborted)
    renderPage()
    expect(screen.queryByRole('button', { name: 'Stop workflow' })).not.toBeInTheDocument()

    startRun()

    expect(await screen.findByRole('button', { name: 'Stop workflow' })).toBeInTheDocument()
  })

  it('aborts the running step, keeps finished output and records a stop, not a failure', async () => {
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'First output', duration: 12 })
      .mockImplementationOnce(pendingUntilAborted)
    renderPage()
    startRun()

    await screen.findByText('Researcher: First output')
    await waitFor(() => expect(mocks.runAgent).toHaveBeenCalledTimes(2))
    const { signal } = mocks.runAgent.mock.calls[1][1]
    expect(signal.aborted).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Stop workflow' }))

    const status = await screen.findByRole('status')
    await waitFor(() =>
      expect(status).toHaveTextContent(
        'Workflow stopped after 1 of 3 steps. Output from the completed steps is kept below.'
      )
    )
    expect(signal.aborted).toBe(true)
    // The third step never starts.
    expect(mocks.runAgent).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Researcher: First output')).toBeInTheDocument()
    expect(screen.getByText(/Stopped before this step finished/)).toBeInTheDocument()
    expect(screen.getByText('Not run: the workflow was stopped.')).toBeInTheDocument()
    expect(screen.queryByText('Step failed')).not.toBeInTheDocument()
    expect(screen.queryByText(/Workflow complete/)).not.toBeInTheDocument()
    // Only the finished step is counted; a stopped run is not a completed use.
    expect(mocks.recordAnalyticsRun).toHaveBeenCalledTimes(1)
    expect(mocks.incrementUsage).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Stop workflow' })).not.toBeInTheDocument()
  })

  it('lets the kept output be copied and the chain be run again', async () => {
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'First output', duration: 12 })
      .mockImplementationOnce(pendingUntilAborted)
    renderPage()
    startRun()
    await screen.findByText('Researcher: First output')
    fireEvent.click(await screen.findByRole('button', { name: 'Stop workflow' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Copy All Outputs' }))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('=== Researcher ===\n\nFirst output')

    fireEvent.click(screen.getByRole('button', { name: 'Run Again' }))
    expect(screen.queryByText(/Workflow stopped/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Run Workflow/ })).toBeInTheDocument()
  })

  it('does not start the next step when the current request ignores the abort', async () => {
    let finishFirst
    mocks.runAgent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = () => resolve({ content: 'First output', duration: 12 })
        })
    )
    renderPage()
    startRun()

    fireEvent.click(await screen.findByRole('button', { name: 'Stop workflow' }))
    finishFirst()

    const status = await screen.findByRole('status')
    await waitFor(() => expect(status).toHaveTextContent('Workflow stopped after 1 of 3 steps.'))
    expect(mocks.runAgent).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Researcher: First output')).toBeInTheDocument()
  })

  it('says when no step had finished before the stop', async () => {
    mocks.runAgent.mockImplementation(pendingUntilAborted)
    renderPage()
    startRun()

    fireEvent.click(await screen.findByRole('button', { name: 'Stop workflow' }))

    const status = await screen.findByRole('status')
    await waitFor(() =>
      expect(status).toHaveTextContent(
        'Workflow stopped after 0 of 3 steps. No step had finished, so there is no output to keep.'
      )
    )
    expect(screen.queryByRole('button', { name: 'Copy All Outputs' })).not.toBeInTheDocument()
  })

  it('aborts the in-flight request when the page is left', async () => {
    mocks.runAgent.mockImplementation(pendingUntilAborted)
    const { unmount } = renderPage()
    startRun()
    await waitFor(() => expect(mocks.runAgent).toHaveBeenCalledTimes(1))
    const { signal } = mocks.runAgent.mock.calls[0][1]

    unmount()

    expect(signal.aborted).toBe(true)
  })
})
