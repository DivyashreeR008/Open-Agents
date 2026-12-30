import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BatchModeRunner from './BatchModeRunner'
import { runBatch } from '../lib/batchRunner'
import { clearBatchState, loadBatchState, saveBatchState } from '../lib/batchPersistence'

vi.mock('../lib/batchRunner', async () => {
  const actual = await vi.importActual('../lib/batchRunner')
  return { ...actual, runBatch: vi.fn() }
})

const agent = {
  id: 'persisted-batch-agent',
  name: 'Persisted Batch Agent',
  inputs: [{ id: 'text', label: 'Text', type: 'text', required: true }],
}

function renderRunner() {
  return render(
    <BatchModeRunner
      agent={agent}
      provider="openai"
      apiKey="test-key"
      selectedModel="gpt-4o"
      systemPrompt=""
    />
  )
}

function runAllSuccessfully() {
  runBatch.mockImplementation(async ({ items, onItemUpdate }) => {
    items.forEach((item, index) => {
      onItemUpdate(index, { status: 'done', output: `output for ${item}` })
    })
  })
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  runBatch.mockReset()
})

describe('BatchModeRunner persistence', () => {
  it('keeps completed items and outputs after unmount and remount', async () => {
    runAllSuccessfully()
    const first = renderRunner()

    fireEvent.change(screen.getByLabelText('Batch items, one per line'), {
      target: { value: 'first\nsecond' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Run Batch \(2\)/ }))
    expect(await screen.findByText('2 of 2 complete')).toBeInTheDocument()
    expect(screen.getByText('output for first')).toBeInTheDocument()

    first.unmount()

    renderRunner()
    expect(screen.getByLabelText('Batch items, one per line')).toHaveValue('first\nsecond')
    expect(screen.getByText('2 of 2 complete')).toBeInTheDocument()
    expect(screen.getByText('output for first')).toBeInTheDocument()
    expect(screen.getByText('output for second')).toBeInTheDocument()
    expect(screen.getAllByText('done')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /Clear batch/i })).toBeInTheDocument()
  })

  it('treats a reloaded running row as cancelled and retries only unfinished items', async () => {
    saveBatchState(agent.id, {
      batchFieldId: 'text',
      rawPaste: 'first\nsecond\nthird',
      fixedInputs: {},
      items: ['first', 'second', 'third'],
      results: [
        { input: 'first', status: 'done', output: 'first output' },
        { input: 'second', status: 'running' },
        { input: 'third', status: 'waiting' },
      ],
    })

    renderRunner()
    expect(screen.getByText('first output')).toBeInTheDocument()
    expect(screen.getByText('cancelled')).toBeInTheDocument()
    expect(screen.getByText('waiting')).toBeInTheDocument()
    expect(screen.getByText(/Stopped before completing/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry unfinished (2)' })).toBeInTheDocument()

    let retriedItems
    runBatch.mockImplementationOnce(async ({ items, onItemUpdate }) => {
      retriedItems = items
      items.forEach((_, index) => {
        onItemUpdate(index, { status: 'done', output: `${items[index]} output` })
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Retry unfinished (2)' }))

    await waitFor(() => expect(screen.getByText('3 of 3 complete')).toBeInTheDocument())
    expect(retriedItems).toEqual(['second', 'third'])
    expect(screen.getByText('first output')).toBeInTheDocument()
    expect(screen.getByText('second output')).toBeInTheDocument()
    expect(screen.getByText('third output')).toBeInTheDocument()
  })

  it('aborts an in-flight batch on unmount and saves the interrupted row as cancelled', async () => {
    let captured
    runBatch.mockImplementationOnce(
      ({ onItemUpdate, signal }) =>
        new Promise((resolve) => {
          captured = { onItemUpdate, signal, resolve }
          onItemUpdate(0, { status: 'running' })
        })
    )

    const { unmount } = renderRunner()
    fireEvent.change(screen.getByLabelText('Batch items, one per line'), {
      target: { value: 'first\nsecond' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Run Batch \(2\)/ }))
    expect(await screen.findByText('running')).toBeInTheDocument()

    unmount()

    expect(captured.signal.aborted).toBe(true)
    const saved = loadBatchState(agent.id)
    expect(saved.rawPaste).toBe('first\nsecond')
    expect(saved.items).toEqual(['first', 'second'])
    expect(saved.results.map((row) => row.status)).toEqual(['cancelled', 'waiting'])

    await act(async () => {
      captured.resolve()
    })

    renderRunner()
    expect(screen.getByText('cancelled')).toBeInTheDocument()
    expect(screen.queryByText('running')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry unfinished (2)' })).toBeInTheDocument()
  })

  it('warns before unload only while a batch is running', async () => {
    let finish
    runBatch.mockImplementationOnce(
      ({ onItemUpdate }) =>
        new Promise((resolve) => {
          onItemUpdate(0, { status: 'running' })
          finish = () => {
            onItemUpdate(0, { status: 'done', output: 'finished' })
            resolve()
          }
        })
    )

    renderRunner()
    fireEvent.change(screen.getByLabelText('Batch items, one per line'), {
      target: { value: 'first' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Run Batch \(1\)/ }))
    expect(await screen.findByText('running')).toBeInTheDocument()

    const duringRun = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(duringRun)
    expect(duringRun.defaultPrevented).toBe(true)

    await act(async () => {
      finish()
    })
    await waitFor(() => expect(screen.getByText('1 of 1 complete')).toBeInTheDocument())

    const afterRun = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(afterRun)
    expect(afterRun.defaultPrevented).toBe(false)
  })

  it('clears saved storage and resets the editor and results', async () => {
    runAllSuccessfully()
    renderRunner()

    const batchInput = screen.getByLabelText('Batch items, one per line')
    fireEvent.change(batchInput, { target: { value: 'first\nsecond' } })
    fireEvent.click(screen.getByRole('button', { name: /Run Batch \(2\)/ }))
    expect(await screen.findByText('2 of 2 complete')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Clear batch/i }))

    expect(batchInput).toHaveValue('')
    expect(screen.queryByText('output for first')).not.toBeInTheDocument()
    expect(screen.queryByText('2 of 2 complete')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Clear batch/i })).not.toBeInTheDocument()
    await waitFor(() => expect(loadBatchState(agent.id)).toBeNull())
  })

  it('shows a visible error when browser storage rejects the save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    clearBatchState(agent.id)

    renderRunner()
    fireEvent.change(screen.getByLabelText('Batch items, one per line'), {
      target: { value: 'first' },
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(/Batch progress could not be saved/)
  })
})
