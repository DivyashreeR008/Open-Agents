import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  useAgents: vi.fn(),
  useDocumentTitle: vi.fn(),
}))

vi.mock('../lib/useAgents', () => ({ useAgents: mocks.useAgents }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: mocks.useDocumentTitle }))
vi.mock('../components/AgentRunner', () => ({
  default: ({ agent }) => <div data-testid="runner">Runner for {agent.name}</div>,
}))

import AgentPage from './AgentPage'

const agent = { id: 'alpha', name: 'Alpha Agent' }

function renderPage(id) {
  return render(
    <MemoryRouter initialEntries={[`/agent/${id}`]}>
      <Routes>
        <Route path="/agent/:id" element={<AgentPage />} />
        <Route path="/agents" element={<div>Agent catalogue</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useAgents.mockReturnValue({
    agents: [agent],
    loading: false,
    error: null,
    reloadAgents: vi.fn(),
  })
})

describe('AgentPage unknown agent links', () => {
  it('names the missing agent and offers a way back to the catalogue', () => {
    renderPage('no-such-agent')

    expect(screen.getByRole('heading', { name: 'Agent not found' })).toBeInTheDocument()
    expect(screen.getByText(/We could not find an agent called "no-such-agent"/)).toBeInTheDocument()
    expect(screen.queryByTestId('runner')).not.toBeInTheDocument()
    expect(mocks.useDocumentTitle).toHaveBeenCalledWith('Agent not found')

    fireEvent.click(screen.getByRole('button', { name: /Back to agents/i }))
    expect(screen.getByText('Agent catalogue')).toBeInTheDocument()
  })

  it('still renders a known agent', () => {
    renderPage('alpha')

    expect(screen.getByTestId('runner')).toHaveTextContent('Runner for Alpha Agent')
    expect(screen.queryByRole('heading', { name: 'Agent not found' })).not.toBeInTheDocument()
  })
})
