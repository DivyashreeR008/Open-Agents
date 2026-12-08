import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const agents = [
  { id: 'a1', name: 'Alpha', category: 'Research', icon: 'search' },
  { id: 'a2', name: 'Beta', category: 'Writing', icon: 'pen' },
  { id: 'a3', name: 'Gamma', category: 'Analysis', icon: 'chart' },
]

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents }) }))
vi.mock('../hooks/useWorkflows', () => ({ saveWorkflow: vi.fn() }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import WorkflowBuilder from './WorkflowBuilder'

function renderPage(state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/workflows/build', state }]}>
      <Routes>
        <Route path="/workflows/build" element={<WorkflowBuilder />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('WorkflowBuilder suite import report', () => {
  it('claims a full import only when every suite agent was added', async () => {
    renderPage({ preselectedAgents: ['a1', 'a2'] })
    expect(await screen.findByText('Suite imported!')).toBeInTheDocument()
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent("We've pre-loaded your custom suite agents.")
    expect(status).not.toHaveTextContent('skipped')
    expect(status).not.toHaveTextContent('not added')
  })

  it('lists every unresolved id and the count of loaded agents', async () => {
    renderPage({ preselectedAgents: ['gone-1', 'a3', 'gone-2'] })
    expect(await screen.findByText('Suite imported!')).toBeInTheDocument()
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent("We've pre-loaded 1 of 3 suite agents.")
    expect(status).toHaveTextContent(
      '2 agents from the suite are no longer available and were skipped: gone-1, gone-2.'
    )
    expect(screen.getByText('1/5 agents')).toBeInTheDocument()
  })

  it('explains an empty suite without claiming an import', async () => {
    renderPage({ preselectedAgents: [] })
    expect(await screen.findByText('No suite agents could be loaded.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('The suite did not include any agents.')
    expect(screen.queryByText('Suite imported!')).not.toBeInTheDocument()
  })

  it('does not crash on a non-array handoff and reports nothing loaded', async () => {
    renderPage({ preselectedAgents: 'a1' })
    expect(await screen.findByText('No suite agents could be loaded.')).toBeInTheDocument()
    expect(screen.getByText('0/5 agents')).toBeInTheDocument()
  })

  it('shows no banner when the builder is opened without a suite', () => {
    renderPage(undefined)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
