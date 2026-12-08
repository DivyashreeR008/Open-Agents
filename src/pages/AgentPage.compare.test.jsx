import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({
    agents: [{ id: 'my agent', name: 'My Agent' }],
    loading: false,
    error: null,
  }),
}))
vi.mock('../components/AgentRunner', () => ({ default: () => <div>runner</div> }))

import AgentPage from './AgentPage'

describe('AgentPage compare link', () => {
  it('links to the comparison with this agent already selected', () => {
    render(
      <MemoryRouter initialEntries={['/agent/my%20agent']}>
        <Routes>
          <Route path="/agent/:id" element={<AgentPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Compare with other agents' })).toHaveAttribute(
      'href',
      '/compare?ids=my%20agent'
    )
  })
})
