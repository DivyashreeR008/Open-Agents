import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import RunTraces from './RunTraces'
import {
  clearTraces,
  createTrace,
  finalizeTrace,
  loadTraces,
  recordStep,
} from '../lib/executionTrace'

// The real storage helpers, with clearTraces wrapped so its calls can be counted.
vi.mock('../lib/executionTrace', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, clearTraces: vi.fn(actual.clearTraces) }
})

function storeTrace({ workflowId, workflowTitle, stepName = 'Draft', status = 'done' }) {
  const trace = createTrace({ workflowId, workflowTitle })
  recordStep(trace, { stepName, input: 'in', output: 'out', durationMs: 5, status: 'done' })
  finalizeTrace(trace, { status })
}

const openDialog = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Clear traces' }))
  return screen.getByRole('alertdialog', { name: 'Clear traces?' })
}

describe('RunTraces', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(clearTraces).mockClear()
  })

  it('renders nothing without a matching trace', () => {
    storeTrace({ workflowId: 'other', workflowTitle: 'Release' })

    const { container } = render(<RunTraces workflowId="mine" workflowTitle="Release" />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows only the traces of the saved workflow id, whatever their title', () => {
    storeTrace({ workflowId: 'mine', workflowTitle: 'Old name', status: 'failed' })
    storeTrace({ workflowId: 'other', workflowTitle: 'Release' })

    render(<RunTraces workflowId="mine" workflowTitle="Release" />)

    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.queryByText('Completed')).not.toBeInTheDocument()
  })

  it('matches an unsaved workflow by title', () => {
    storeTrace({ workflowId: null, workflowTitle: 'Release', status: 'stopped' })
    storeTrace({ workflowId: null, workflowTitle: 'Research' })
    storeTrace({ workflowId: 'saved', workflowTitle: 'Release', status: 'failed' })

    render(<RunTraces workflowId={null} workflowTitle="Release" />)

    expect(screen.getByText('Stopped')).toBeInTheDocument()
    expect(screen.queryByText('Completed')).not.toBeInTheDocument()
    expect(screen.queryByText('Failed')).not.toBeInTheDocument()
  })

  it('shows the TraceViewer once a trace is opened', async () => {
    storeTrace({ workflowId: 'mine', stepName: 'Write summary' })

    render(<RunTraces workflowId="mine" />)
    expect(screen.queryByText('Write summary')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Completed'))

    expect(await screen.findByText('Write summary')).toBeInTheDocument()
    expect(screen.getByText('Timeline')).toBeInTheDocument()
  })

  it('clears the traces after confirmation and reports it', () => {
    storeTrace({ workflowId: 'mine' })

    render(<RunTraces workflowId="mine" />)
    const dialog = openDialog()
    expect(clearTraces).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear traces' }))

    expect(clearTraces).toHaveBeenCalledTimes(1)
    expect(loadTraces()).toEqual([])
    expect(screen.getByRole('status')).toHaveTextContent('Run traces cleared.')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it.each(['Cancel', 'Close dialog'])('keeps the traces when %s is clicked', (name) => {
    storeTrace({ workflowId: 'mine' })

    render(<RunTraces workflowId="mine" />)
    fireEvent.click(within(openDialog()).getByRole('button', { name }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(clearTraces).not.toHaveBeenCalled()
    expect(loadTraces()).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Run traces' })).toBeInTheDocument()
  })
})
