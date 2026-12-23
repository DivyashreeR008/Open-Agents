import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mockAgents = [
  { id: 'alpha', name: 'Alpha Writer', description: 'Writes alpha things', category: 'Writing' },
  { id: 'beta', name: 'Beta Analyst', description: 'Analyses beta things', category: 'Data' },
  { id: 'gamma', name: 'Gamma Planner', description: 'Plans gamma things', category: 'Business' },
]

let agentsState
vi.mock('../lib/useAgents', () => ({ useAgents: () => agentsState }))

import ComparePage from './ComparePage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/compare']}>
      <Routes>
        <Route path="/compare" element={<ComparePage />} />
      </Routes>
    </MemoryRouter>
  )
}

function optionValues() {
  return within(screen.getByLabelText('Add an agent'))
    .getAllByRole('option')
    .map((option) => option.value)
}

beforeEach(() => {
  agentsState = { agents: mockAgents, loading: false, error: null }
})

describe('ComparePage filter clearing', () => {
  it('shows no clear control while the filter is empty', () => {
    renderPage()

    expect(screen.queryByRole('button', { name: 'Clear agent filter' })).not.toBeInTheDocument()
  })

  it('clears the filter and restores every candidate', async () => {
    const user = userEvent.setup()
    renderPage()

    const filter = screen.getByLabelText('Filter agents')
    await user.type(filter, 'alpha')

    expect(optionValues()).toEqual(['', 'alpha'])

    await user.click(screen.getByRole('button', { name: 'Clear agent filter' }))

    expect(filter).toHaveValue('')
    expect(optionValues()).toEqual(['', 'alpha', 'beta', 'gamma'])
    expect(screen.queryByRole('button', { name: 'Clear agent filter' })).not.toBeInTheDocument()
  })

  it('keeps the clear control keyboard reachable and returns focus to the field', async () => {
    const user = userEvent.setup()
    renderPage()

    const filter = screen.getByLabelText('Filter agents')
    await user.type(filter, 'beta')

    const clear = screen.getByRole('button', { name: 'Clear agent filter' })
    clear.focus()
    await user.keyboard('{Enter}')

    expect(filter).toHaveValue('')
    expect(filter).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Filter cleared.')
  })
})
