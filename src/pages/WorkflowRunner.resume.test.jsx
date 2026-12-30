import { beforeEach, describe, expect, it, vi } from 'vitest'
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
  {
    id: 'claude',
    name: 'Claude',
    category: 'Writing',
    provider: 'anthropic',
    systemPrompt: 'Claude.',
    outputType: 'text',
  },
  {
    id: 'classify',
    name: 'Classifier',
    category: 'Data Science',
    provider: 'any',
    systemPrompt: 'Classify.',
    outputType: 'text',
  },
  {
    id: 'publisher',
    name: 'Publisher',
    category: 'Marketing',
    provider: 'any',
    systemPrompt: 'Publish.',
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

const linearWorkflow = {
  id: 'w-resume',
  title: 'Research chain',
  agents: ['a1', 'a2', 'a3'],
}

function renderPage(workflow = linearWorkflow) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/workflows/w-resume/run', state: { workflow } }]}>
      <Routes>
        <Route path="/workflows/:id/run" element={<WorkflowRunner />} />
      </Routes>
    </MemoryRouter>
  )
}

function setInput(value) {
  fireEvent.change(screen.getByLabelText(/Your Input/), { target: { value } })
}

function startRun() {
  setInput('Start')
  fireEvent.click(screen.getByRole('button', { name: /Run Workflow/ }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runAgent.mockReset()
  mocks.incrementUsage.mockResolvedValue(undefined)
})

describe('WorkflowRunner step retry and resume', () => {
  it('retries only the failed step and later steps, reusing earlier outputs', async () => {
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'First output', duration: 1 })
      .mockRejectedValueOnce(new Error('Step two failed'))
    renderPage()
    startRun()

    expect(await screen.findByText('Step two failed')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Step 1 keeps its output and is reused. Step 2 and the steps after it will run again.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry step 2' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Step 3/ })).toBeDisabled()
    expect(mocks.runAgent).toHaveBeenCalledTimes(2)

    mocks.runAgent
      .mockResolvedValueOnce({ content: 'Second recovered', duration: 2 })
      .mockResolvedValueOnce({ content: 'Third done', duration: 3 })
    fireEvent.click(screen.getByRole('button', { name: 'Retry step 2' }))

    expect(
      await screen.findByText('Workflow complete! All 3 steps finished successfully.')
    ).toBeInTheDocument()
    expect(mocks.runAgent).toHaveBeenCalledTimes(4)
    expect(mocks.runAgent).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ systemPrompt: 'Write.', userMessage: 'First output' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(mocks.runAgent).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({ systemPrompt: 'Edit.', userMessage: 'Second recovered' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(screen.getByText('Researcher: First output')).toBeInTheDocument()
    expect(screen.getByText('Writer: Second recovered')).toBeInTheDocument()
    expect(screen.getByText('Editor: Third done')).toBeInTheDocument()
  })

  it('resumes from a chosen step with edited input and keeps earlier results', async () => {
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'One', duration: 1 })
      .mockResolvedValueOnce({ content: 'Two', duration: 2 })
      .mockResolvedValueOnce({ content: 'Three', duration: 3 })
    renderPage()
    startRun()

    expect(
      await screen.findByText('Workflow complete! All 3 steps finished successfully.')
    ).toBeInTheDocument()
    expect(screen.getByText('Researcher: One')).toBeInTheDocument()
    expect(screen.getByText('Writer: Two')).toBeInTheDocument()
    expect(screen.getByText('Editor: Three')).toBeInTheDocument()

    setInput('Edited input')
    fireEvent.change(screen.getByLabelText('Start from step'), { target: { value: '2' } })
    expect(
      screen.getByText(
        'Steps 1–2 keep their results and are reused. Step 3 and the steps after it will run again.'
      )
    ).toBeInTheDocument()

    mocks.runAgent.mockResolvedValueOnce({ content: 'Three revised', duration: 4 })
    fireEvent.click(screen.getByRole('button', { name: 'Resume from step 3' }))

    expect(
      await screen.findByText('Workflow complete! All 3 steps finished successfully.')
    ).toBeInTheDocument()
    expect(mocks.runAgent).toHaveBeenCalledTimes(4)
    expect(mocks.runAgent).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({ systemPrompt: 'Edit.', userMessage: 'Two' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(screen.getByText('Researcher: One')).toBeInTheDocument()
    expect(screen.getByText('Writer: Two')).toBeInTheDocument()
    expect(screen.getByText('Editor: Three revised')).toBeInTheDocument()
  })

  it('resumes a conditional branch at the failed branch step without duplicating it', async () => {
    const workflow = {
      id: 'w-branch',
      title: 'Branching workflow',
      agents: [
        'classify',
        {
          type: 'conditional_branch',
          id: 'route',
          condition: '{{ steps.classify.output }}',
          branches: {
            technical: ['a2'],
            default: ['a3'],
          },
        },
        'publisher',
      ],
    }
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'technical', duration: 1 })
      .mockRejectedValueOnce(new Error('Writer unavailable'))
    renderPage(workflow)
    startRun()

    expect(await screen.findByText('Writer unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry step 3' })).toBeInTheDocument()
    expect(mocks.runAgent).toHaveBeenCalledTimes(2)

    mocks.runAgent
      .mockResolvedValueOnce({ content: 'Draft ready', duration: 2 })
      .mockResolvedValueOnce({ content: 'Published', duration: 3 })
    fireEvent.click(screen.getByRole('button', { name: 'Retry step 3' }))

    expect(
      await screen.findByText('Workflow complete! All 4 steps finished successfully.')
    ).toBeInTheDocument()
    expect(mocks.runAgent).toHaveBeenCalledTimes(4)
    expect(mocks.runAgent).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ systemPrompt: 'Write.', userMessage: 'technical' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(mocks.runAgent).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({ systemPrompt: 'Publish.', userMessage: 'Draft ready' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(screen.getByText('Writer: Draft ready')).toBeInTheDocument()
    expect(screen.getByText('Publisher: Published')).toBeInTheDocument()
  })

  it('resumes after a stop without rerunning completed steps', async () => {
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'First output', duration: 1 })
      .mockImplementationOnce(
        (_params, { signal } = {}) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () =>
              reject(new DOMException('The operation was aborted.', 'AbortError'))
            )
          })
      )
    renderPage()
    startRun()

    expect(await screen.findByText('Researcher: First output')).toBeInTheDocument()
    await waitFor(() => expect(mocks.runAgent).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('button', { name: 'Stop workflow' }))
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Workflow stopped after 1 of 3 steps.')
    )

    fireEvent.change(screen.getByLabelText('Start from step'), { target: { value: '1' } })
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'Second recovered', duration: 2 })
      .mockResolvedValueOnce({ content: 'Third done', duration: 3 })
    fireEvent.click(screen.getByRole('button', { name: 'Resume from step 2' }))

    expect(
      await screen.findByText('Workflow complete! All 3 steps finished successfully.')
    ).toBeInTheDocument()
    expect(mocks.runAgent).toHaveBeenCalledTimes(4)
    expect(mocks.runAgent).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ systemPrompt: 'Write.', userMessage: 'First output' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(screen.getByText('Researcher: First output')).toBeInTheDocument()
    expect(screen.getByText('Writer: Second recovered')).toBeInTheDocument()
    expect(screen.getByText('Editor: Third done')).toBeInTheDocument()
  })

  it('resumes without the key of a finished step, and keeps the page when blocked', async () => {
    sessionStorage.setItem('oa_apikey_anthropic', 'sk-anthropic')
    mocks.runAgent
      .mockResolvedValueOnce({ content: 'First output', duration: 1 })
      .mockRejectedValueOnce(new Error('Step two failed'))
      .mockResolvedValueOnce({ content: 'Second recovered', duration: 1 })
    renderPage({ ...linearWorkflow, agents: ['claude', 'a2'] })
    startRun()
    expect(await screen.findByText('Step two failed')).toBeInTheDocument()
    sessionStorage.clear()

    // restarting from step 1 needs the Anthropic key again, so nothing is reset
    fireEvent.change(screen.getByLabelText('Start from step'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /Resume from step 1/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('No usable API key for Anthropic.')
    expect(screen.getByText('Claude: First output')).toBeInTheDocument()
    expect(screen.getByText('Step two failed')).toBeInTheDocument()
    expect(mocks.runAgent).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'Retry step 2' }))
    expect(await screen.findByText('Writer: Second recovered')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
