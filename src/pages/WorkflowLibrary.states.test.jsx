import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  fetchWorkflows: vi.fn(),
  subscribeToAllWorkflows: vi.fn(() => ({})),
  removeChannel: vi.fn(),
}))

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents: [] }) }))
vi.mock('../hooks/useWorkflows', () => ({
  fetchWorkflows: mocks.fetchWorkflows,
  subscribeToAllWorkflows: mocks.subscribeToAllWorkflows,
}))
vi.mock('../lib/supabase', () => ({ supabase: { removeChannel: mocks.removeChannel } }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import WorkflowLibrary from './WorkflowLibrary'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/workflows']}>
      <Routes>
        <Route path="/workflows" element={<WorkflowLibrary />} />
        <Route path="/workflows/build" element={<div>Workflow builder</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => vi.clearAllMocks())

describe('WorkflowLibrary states', () => {
  it('renders the loading state before the fetch settles', () => {
    mocks.fetchWorkflows.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getByText(/Loading workflows/)).toBeInTheDocument()
  })

  it('renders the connection error without the empty state', async () => {
    mocks.fetchWorkflows.mockResolvedValue({ error: new Error('offline') })
    renderPage()
    expect(await screen.findByText(/couldn't load the workflows/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'No workflows yet' })).not.toBeInTheDocument()
  })

  it('shows plain-language copy with no developer setup instructions and a retry action', async () => {
    mocks.fetchWorkflows.mockResolvedValue({ error: new Error('offline') })
    renderPage()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Check your internet connection and try again.')
    expect(alert.textContent).not.toMatch(/supabase|\.env|credentials|restart/i)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('retries the fetch and shows the workflows once it succeeds', async () => {
    mocks.fetchWorkflows
      .mockResolvedValueOnce({ error: new Error('offline') })
      .mockResolvedValueOnce({
        data: [{ id: 'w1', title: 'Launch', description: '', agents: [], usage_count: 0 }],
      })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Launch' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mocks.fetchWorkflows).toHaveBeenCalledTimes(2)
  })

  it('shows the loading state while retrying and stays on the error if the retry fails', async () => {
    let finish
    mocks.fetchWorkflows
      .mockResolvedValueOnce({ error: new Error('offline') })
      .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(screen.getByText(/Loading workflows/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    finish({ error: new Error('still offline') })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('treats a rejected fetch as a load error instead of loading forever', async () => {
    mocks.fetchWorkflows.mockRejectedValue(new Error('network down'))
    renderPage()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText(/Loading workflows/)).not.toBeInTheDocument()
  })

  it('renders the first-workflow action for an empty catalogue', async () => {
    mocks.fetchWorkflows.mockResolvedValue({ data: [] })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No workflows yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Build a workflow' })).toBeInTheDocument()
  })

  it('restores the full list when a search is cleared', async () => {
    mocks.fetchWorkflows.mockResolvedValue({
      data: [{ id: 'w1', title: 'Launch', description: 'ship', agents: [], usage_count: 0 }],
    })
    renderPage()
    await screen.findByRole('heading', { name: 'Launch' })
    const input = screen.getByLabelText('Search workflows')
    fireEvent.change(input, { target: { value: 'nothing' } })
    expect(screen.getByRole('heading', { name: 'No workflows found' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByRole('heading', { name: 'Launch' })).toBeInTheDocument()
  })
})
