import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BatchModeRunner from './BatchModeRunner'

const agent = {
  id: 'import-error-agent',
  name: 'Import Error Agent',
  inputs: [{ id: 'text', label: 'Text', type: 'text', required: true }],
}

function renderRunner() {
  render(
    <BatchModeRunner
      agent={agent}
      provider="openai"
      apiKey="test-key"
      selectedModel="gpt-4o"
      systemPrompt=""
    />
  )
}

function upload(content, name) {
  fireEvent.change(screen.getByLabelText('Upload a CSV or text file of batch items'), {
    target: { files: [new File([content], name)] },
  })
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('BatchModeRunner file import errors', () => {
  it('names the line of an unclosed quote instead of merging the rows after it', async () => {
    renderRunner()
    upload('first\n"second\nthird\nfourth', 'broken.csv')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('broken.csv was not loaded')
    expect(alert).toHaveTextContent('line 2')
    expect(screen.queryByText(/detected/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run Batch (0)' })).toBeDisabled()
  })

  it.each(['empty.csv', 'empty.txt'])('says when %s has no items', async (name) => {
    renderRunner()
    upload('\n  \n', name)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `${name} was not loaded: it has no items.`
    )
  })

  it('says when the browser cannot read the file', async () => {
    vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function () {
      this.onerror?.(new Event('error'))
    })
    renderRunner()
    upload('first', 'locked.csv')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'locked.csv was not loaded: the browser could not read it.'
    )
  })

  it('keeps the current items when a file is rejected', async () => {
    renderRunner()
    fireEvent.change(screen.getByLabelText('Batch items, one per line'), {
      target: { value: 'one\ntwo' },
    })
    upload('"broken', 'broken.csv')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('2 items detected')).toBeInTheDocument()
  })

  it('clears the message after a valid file or new pasted items', async () => {
    renderRunner()
    upload('"broken', 'broken.csv')
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    upload('"fixed"', 'broken.csv')
    expect(await screen.findByText('1 item detected')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())

    upload('"broken again', 'broken.csv')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Batch items, one per line'), {
      target: { value: 'pasted' },
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
