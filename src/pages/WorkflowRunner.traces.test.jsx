import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { loadTraces } from '../lib/executionTrace'

const mocks = vi.hoisted(() => ({ runAgent: vi.fn(), incrementUsage: vi.fn() }))

const agents = [
  { id: 'a1', name: 'Researcher', category: 'Research', provider: 'any', systemPrompt: 'Find.' },
  { id: 'a2', name: 'Writer', category: 'Writing', provider: 'any', systemPrompt: 'Write.' },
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
vi.mock('../lib/useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../hooks/useWorkflows', () => ({
  fetchWorkflowById: vi.fn(),
  incrementUsage: mocks.incrementUsage,
}))
vi.mock('../lib/exportMarkdown', () => ({ exportWorkflowAsMarkdown: vi.fn() }))
vi.mock('../components/ApiKeyBar', () => ({ default: () => null }))
vi.mock('../components/OutputRenderer', () => ({ default: ({ content }) => <div>{content}</div> }))
vi.mock('../components/RunRating', () => ({ default: () => null }))

import WorkflowRunner from './WorkflowRunner'

const workflow = { id: 'w1', title: 'Research chain', agents: ['a1', 'a2'] }

function renderPage(wf = workflow) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/workflows/w1/run', state: { workflow: wf } }]}>
      <Routes>
        <Route path="/workflows/:id/run" element={<WorkflowRunner />} />
      </Routes>
    </MemoryRouter>
  )
}

function startRun() {
  fireEvent.change(screen.getByLabelText(/Your Input/), { target: { value: 'Start' } })
  fireEvent.click(screen.getByRole('button', { name: /Run Workflow/ }))
}

const traceHeading = () => screen.queryByRole('heading', { name: 'Run traces' })

async function finishedRun(wf) {
  mocks.runAgent
    .mockResolvedValueOnce({ content: 'First output' })
    .mockResolvedValueOnce({ content: 'Second output' })
  const view = renderPage(wf)
  startRun()
  await screen.findByRole('heading', { name: 'Run traces' })
  return view
}

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  mocks.runAgent.mockReset()
  mocks.incrementUsage.mockReset().mockResolvedValue(undefined)
})

describe('WorkflowRunner execution traces', () => {
  it('stores one finished trace per run with chained inputs and no secrets', async () => {
    // A usage call that never settles must not lose the trace.
    mocks.incrementUsage.mockReturnValue(new Promise(() => {}))
    await finishedRun()

    const [trace, ...rest] = loadTraces()
    expect(rest).toEqual([])
    expect(trace).toMatchObject({
      workflowId: 'w1',
      workflowTitle: 'Research chain',
      status: 'done',
      finalOutput: 'Second output',
    })
    expect(trace.steps).toMatchObject([
      { stepName: 'Researcher', input: 'Start', output: 'First output', status: 'done' },
      { stepName: 'Writer', input: 'First output', output: 'Second output', status: 'done' },
    ])
    const stored = localStorage.getItem('oa_execution_traces')
    expect(stored).not.toContain('sk-test')
    expect(stored).not.toContain('Find.')
  })

  it('stores a failed run with its error', async () => {
    mocks.runAgent.mockRejectedValueOnce(new Error('Provider timeout'))
    renderPage()
    startRun()
    await screen.findByRole('heading', { name: 'Run traces' })

    const [trace] = loadTraces()
    expect(trace).toMatchObject({ status: 'failed', finalOutput: null })
    expect(trace.steps).toMatchObject([{ status: 'failed', error: 'Provider timeout' }])
  })

  it('records a step that fails before any provider call', async () => {
    renderPage({ ...workflow, agents: ['missing'] })
    startRun()
    await screen.findByRole('heading', { name: 'Run traces' })

    expect(loadTraces()[0].steps).toMatchObject([
      { status: 'failed', durationMs: 0, error: 'Agent "missing" not found in registry.' },
    ])
  })

  it('records the conditional step with its chosen branch', async () => {
    mocks.runAgent.mockResolvedValue({ content: 'yes' })
    renderPage({
      ...workflow,
      agents: [
        'a1',
        {
          type: 'conditional_branch',
          id: 'route',
          condition: '{{ steps.a1.output }}',
          branches: { yes: ['a2'], default: ['a1'] },
        },
      ],
    })
    startRun()
    await screen.findByRole('heading', { name: 'Run traces' })

    expect(loadTraces()[0].steps).toMatchObject([
      { stepType: 'agent' },
      { stepType: 'conditional', output: 'yes', status: 'done' },
      { stepName: 'Writer', status: 'done' },
    ])
  })

  it('stores only the steps a resumed run ran', async () => {
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'First output' })
      .mockRejectedValueOnce(new Error('Provider timeout'))
      .mockResolvedValueOnce({ content: 'Second output' })
    renderPage()
    startRun()
    fireEvent.click(await screen.findByRole('button', { name: /Retry step 2/ }))
    await waitFor(() => expect(loadTraces()).toHaveLength(2))

    expect(loadTraces()[0].steps).toMatchObject([{ stepName: 'Writer', input: 'First output' }])
  })

  it('stores a stopped run as stopped', async () => {
    mocks.runAgent.mockImplementation(
      (_params, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))
        })
    )
    renderPage()
    startRun()
    fireEvent.click(await screen.findByRole('button', { name: 'Stop workflow' }))
    await screen.findByRole('heading', { name: 'Run traces' })

    const [trace] = loadTraces()
    expect(trace).toMatchObject({ status: 'stopped', finalOutput: null })
    expect(trace.steps).toMatchObject([{ status: 'stopped' }])

    const summary = screen.getByText('Stopped', { selector: 'summary span' })
    fireEvent.click(summary)
    expect(await screen.findByText('Total', { exact: false })).toBeInTheDocument()
    expect(screen.getAllByText('Stopped')).toHaveLength(2)
  })

  it('shows stored traces on a fresh load, and only for this workflow', async () => {
    const view = await finishedRun()
    view.unmount()

    const again = renderPage()
    expect(traceHeading()).toBeInTheDocument()
    fireEvent.click(screen.getByText('Completed'))
    expect(await screen.findByRole('button', { name: /Researcher/ })).toBeInTheDocument()
    again.unmount()

    renderPage({ ...workflow, id: 'other' })
    expect(traceHeading()).not.toBeInTheDocument()
  })

  it('does not mix up two unsaved workflows, which both have no id', async () => {
    const draft = await finishedRun({ ...workflow, id: null, title: 'Draft A' })
    draft.unmount()

    renderPage({ ...workflow, id: null, title: 'Draft B' })
    expect(traceHeading()).not.toBeInTheDocument()
  })

  it('gives a rejected key a reason without storing the provider detail', async () => {
    mocks.runAgent.mockRejectedValueOnce({ type: 'invalid_api_key', detail: 'Bad key sk-test' })
    renderPage()
    startRun()
    await screen.findByRole('heading', { name: 'Run traces' })

    expect(loadTraces()[0].steps[0].error).toBe('The API key for openai was rejected.')
    expect(localStorage.getItem('oa_execution_traces')).not.toContain('sk-test')
  })

  it('bounds a very long provider error', async () => {
    mocks.runAgent.mockRejectedValueOnce(new Error('x'.repeat(20000)))
    renderPage()
    startRun()
    await screen.findByRole('heading', { name: 'Run traces' })

    expect(loadTraces()[0].steps[0].error.length).toBeLessThan(8100)
  })

  it('clears traces only after confirmation', async () => {
    await finishedRun()

    fireEvent.click(screen.getByRole('button', { name: 'Clear traces' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent(/all workflows.*cannot be undone/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(loadTraces()).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Clear traces' }))
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Clear traces' })
    )
    expect(loadTraces()).toEqual([])
    expect(traceHeading()).not.toBeInTheDocument()
    expect(screen.getByText('Run traces cleared.')).toHaveAttribute('role', 'status')
  })

  it('keeps listing traces that storage refused to remove', async () => {
    await finishedRun()
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Clear traces' }))
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Clear traces' })
    )
    expect(traceHeading()).toBeInTheDocument()
  })
})
