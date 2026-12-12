import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { expectNoA11yViolations } from '../test/a11y'

const agents = [
  { id: 'a1', name: 'Alpha', category: 'Research', icon: 'search' },
  { id: 'a2', name: 'Beta', category: 'Writing', icon: 'pen' },
  { id: 'a3', name: 'Gamma', category: 'Analysis', icon: 'chart' },
]
const saveWorkflow = vi.hoisted(() => vi.fn())

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents }) }))
vi.mock('../hooks/useWorkflows', () => ({ saveWorkflow }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import WorkflowBuilder from './WorkflowBuilder'

function Runner() {
  const { state } = useLocation()
  return <div data-testid="run-agents">{state.workflow.agents.join(',')}</div>
}

function renderPage(state = { preselectedAgents: ['a1', 'a2', 'a3'] }) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/workflows/build', state }]}>
      <Routes>
        <Route path="/workflows" element={<div>Library</div>} />
        <Route path="/workflows/build" element={<WorkflowBuilder />} />
        <Route path="/workflows/preview/run" element={<Runner />} />
      </Routes>
    </MemoryRouter>
  )
}

const order = () =>
  screen
    .getAllByRole('button', { name: /^Remove / })
    .map((b) => b.getAttribute('aria-label').replace('Remove ', ''))

beforeEach(() => vi.clearAllMocks())

describe('WorkflowBuilder step reordering', () => {
  it('moves a step down and up', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Remove Alpha' })
    fireEvent.click(screen.getByRole('button', { name: 'Move Alpha down to step 2' }))
    expect(order()).toEqual(['Beta', 'Alpha', 'Gamma'])
    fireEvent.click(screen.getByRole('button', { name: 'Move Gamma up to step 2' }))
    expect(order()).toEqual(['Beta', 'Gamma', 'Alpha'])
  })

  it('disables up on the first step and down on the last', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Remove Alpha' })
    expect(screen.getByRole('button', { name: 'Move Alpha up to step 0' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Gamma down to step 4' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Beta up to step 1' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Move Beta down to step 3' })).toBeEnabled()
  })

  it('keeps both controls disabled for a single step', async () => {
    renderPage({ preselectedAgents: ['a1'] })
    await screen.findByRole('button', { name: 'Remove Alpha' })
    expect(screen.getByRole('button', { name: /^Move Alpha up/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Move Alpha down/ })).toBeDisabled()
  })

  it('updates the preview, step numbers and announces the move', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Remove Alpha' })
    fireEvent.click(screen.getByRole('button', { name: 'Move Gamma up to step 2' }))
    expect(screen.getByText('Gamma moved to step 2 of 3')).toBeInTheDocument()
    const preview = screen.getByText('Workflow Preview').parentElement
    expect(preview.textContent).toMatch(/Alpha.*Gamma.*Beta/)
  })

  it('works from the keyboard and keeps focus on the moved step', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('button', { name: 'Remove Alpha' })
    const down = screen.getByRole('button', { name: 'Move Alpha down to step 2' })
    down.focus()
    await user.keyboard('{Enter}')
    expect(order()).toEqual(['Beta', 'Alpha', 'Gamma'])
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Move Alpha down to step 3' })).toHaveFocus()
    )
    await user.keyboard(' ')
    expect(order()).toEqual(['Beta', 'Gamma', 'Alpha'])
    // Alpha is now last: focus falls back to its enabled up button
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Move Alpha up to step 2' })).toHaveFocus()
    )
  })

  it('runs the chain in the displayed order', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Remove Alpha' })
    fireEvent.change(screen.getByLabelText(/Workflow Title/), { target: { value: 'Flow' } })
    fireEvent.click(screen.getByRole('button', { name: 'Move Gamma up to step 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move Gamma up to step 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Run Without Saving' }))
    expect((await screen.findByTestId('run-agents')).textContent).toBe('a3,a1,a2')
  })

  it('saves the chain in the displayed order', async () => {
    saveWorkflow.mockResolvedValue({ data: {}, error: null })
    renderPage()
    await screen.findByRole('button', { name: 'Remove Alpha' })
    fireEvent.change(screen.getByLabelText(/Workflow Title/), { target: { value: 'Flow' } })
    fireEvent.click(screen.getByRole('button', { name: 'Move Alpha down to step 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Workflow' }))
    await screen.findByText('Library')
    expect(saveWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ agents: ['a2', 'a1', 'a3'] })
    )
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = renderPage()
    await screen.findByRole('button', { name: 'Remove Alpha' })
    await expectNoA11yViolations(container)
  })
})
