import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import ComparePage from './ComparePage'
import AgentCard from '../components/AgentCard'
import { expectNoA11yViolations } from '../test/a11y'

const mockAgents = [
  {
    id: 'alpha',
    name: 'Alpha Writer',
    description: 'Writes alpha things',
    category: 'Writing',
    provider: 'openai',
    model: 'gpt-x',
    outputType: 'markdown',
    inputs: [{ id: 'topic', label: 'Topic', required: true }],
    exampleInputs: { topic: 'Launch post' },
  },
  {
    id: 'beta',
    name: 'Beta Analyst',
    description: 'Analyses beta things',
    category: 'Data',
    provider: 'anthropic',
    outputType: 'json',
    inputs: [],
    exampleInputs: {},
  },
  {
    id: 'gamma',
    name: 'Gamma Planner',
    description: 'Plans gamma things',
    category: 'Business',
    provider: 'gemini',
    inputs: [{ id: 'goal', label: 'Goal' }],
  },
  { id: 'delta', name: 'Delta Helper', description: 'Helps', category: 'Misc', provider: 'any' },
]

let agentsState
vi.mock('../lib/useAgents', () => ({ useAgents: () => agentsState }))

function Probe() {
  const location = useLocation()
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/compare"
          element={
            <>
              <ComparePage />
              <Probe />
            </>
          }
        />
        <Route path="/agents" element={<AgentCard agent={mockAgents[0]} />} />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>
  )

const headerNames = () =>
  screen
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent)
    .filter(Boolean)

describe('ComparePage', () => {
  beforeEach(() => {
    agentsState = { agents: mockAgents, loading: false, error: null }
  })

  it('aligns the same attributes for each agent, in the order they were added', () => {
    renderAt('/compare?ids=beta,alpha')

    const table = screen.getByRole('table', { name: /Beta Analyst, Alpha Writer/ })
    expect(headerNames()[0]).toMatch(/^Beta Analyst/)
    expect(headerNames()[1]).toMatch(/^Alpha Writer/)

    const rowLabels = within(table)
      .getAllByRole('rowheader')
      .map((cell) => cell.textContent)
    expect(rowLabels).toEqual([
      'Description',
      'Category',
      'Provider',
      'Model',
      'Output type',
      'Inputs',
      'Example inputs',
    ])

    const providerRow = within(table).getByRole('rowheader', { name: 'Provider' }).closest('tr')
    expect(
      within(providerRow)
        .getAllByRole('cell')
        .map((c) => c.textContent)
    ).toEqual(['Anthropic', 'OpenAI'])
    const outputRow = within(table).getByRole('rowheader', { name: 'Output type' }).closest('tr')
    expect(
      within(outputRow)
        .getAllByRole('cell')
        .map((c) => c.textContent)
    ).toEqual(['json', 'markdown'])
  })

  it('shows example inputs with their labels and says when something is not provided', () => {
    renderAt('/compare?ids=alpha,beta')
    const table = screen.getByRole('table')
    const exampleRow = within(table)
      .getByRole('rowheader', { name: 'Example inputs' })
      .closest('tr')
    const [alpha, beta] = within(exampleRow).getAllByRole('cell')
    expect(alpha).toHaveTextContent('TopicLaunch post')
    expect(beta).toHaveTextContent('Not provided')
    const modelRow = within(table).getByRole('rowheader', { name: 'Model' }).closest('tr')
    expect(within(modelRow).getAllByRole('cell')[1]).toHaveTextContent('Not provided')
  })

  it('does not reorder or highlight agents: the page has no ranking language', () => {
    renderAt('/compare?ids=gamma,alpha,beta')
    expect(headerNames().map((n) => n.split('Open')[0])).toEqual([
      'Gamma Planner',
      'Alpha Writer',
      'Beta Analyst',
    ])
    expect(document.body.textContent).not.toMatch(/recommended|best|winner|top pick|popular/i)
  })

  it('adds an agent from the picker, updates the link and announces it', async () => {
    const user = userEvent.setup()
    renderAt('/compare?ids=alpha')

    await user.selectOptions(screen.getByLabelText('Add an agent'), 'beta')

    expect(screen.getByTestId('location')).toHaveTextContent('/compare?ids=alpha%2Cbeta')
    expect(headerNames()).toHaveLength(2)
    expect(document.body.textContent).toContain('Added Beta Analyst. Comparing 2 agents.')
    expect(screen.queryByRole('option', { name: 'Alpha Writer' })).not.toBeInTheDocument()
  })

  it('removes an agent and announces it', async () => {
    const user = userEvent.setup()
    renderAt('/compare?ids=alpha,beta')

    await user.click(screen.getByRole('button', { name: 'Remove Alpha Writer from comparison' }))

    expect(screen.getByTestId('location')).toHaveTextContent('/compare?ids=beta')
    expect(document.body.textContent).toContain('Removed Alpha Writer. Comparing 1 agent.')
    expect(screen.getByText(/Add at least one more agent/)).toBeInTheDocument()
  })

  it('stops at three agents and offers no picker until one is removed', async () => {
    const user = userEvent.setup()
    renderAt('/compare?ids=alpha,beta,gamma,delta')

    expect(headerNames()).toHaveLength(3)
    expect(screen.getByText(/comparing the maximum of 3/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Add an agent')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove Gamma Planner from comparison' }))
    expect(screen.getByLabelText('Add an agent')).toBeInTheDocument()
  })

  it('filters the picker by text', async () => {
    const user = userEvent.setup()
    renderAt('/compare?ids=alpha')

    await user.type(screen.getByLabelText('Filter agents'), 'plans')
    const picker = screen.getByLabelText('Add an agent')
    expect(within(picker).getByRole('option', { name: 'Gamma Planner' })).toBeInTheDocument()
    expect(within(picker).queryByRole('option', { name: 'Delta Helper' })).not.toBeInTheDocument()

    await user.clear(screen.getByLabelText('Filter agents'))
    await user.type(screen.getByLabelText('Filter agents'), 'zzzz')
    expect(screen.getByText('No matching agents.')).toBeInTheDocument()
  })

  it('skips unknown ids and says so, and drops them when the comparison changes', async () => {
    const user = userEvent.setup()
    renderAt('/compare?ids=alpha,ghost')

    expect(screen.getByRole('note')).toHaveTextContent('ghost')
    expect(headerNames()).toHaveLength(1)

    await user.selectOptions(screen.getByLabelText('Add an agent'), 'beta')
    expect(screen.getByTestId('location')).toHaveTextContent('/compare?ids=alpha%2Cbeta')
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('shows an empty state with nothing selected and no table', () => {
    renderAt('/compare')
    expect(screen.getByText('No agents selected')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('reports a loading and an error state instead of an empty comparison', () => {
    agentsState = { agents: [], loading: true, error: null }
    const { unmount } = renderAt('/compare?ids=alpha')
    expect(screen.getByRole('status')).toHaveTextContent('Loading agents')
    unmount()

    agentsState = { agents: [], loading: false, error: new Error('x') }
    renderAt('/compare?ids=alpha')
    expect(screen.getByRole('alert')).toHaveTextContent(/cannot be compared/)
  })

  it('has a scrollable, labelled table region and no accessibility violations', async () => {
    const { container } = renderAt('/compare?ids=alpha,beta')
    expect(screen.getByRole('region', { name: 'Agent comparison table' })).toHaveAttribute(
      'tabindex',
      '0'
    )
    await expectNoA11yViolations(container)
  })
})

describe('Compare entry point on catalogue cards', () => {
  it('opens the comparison with that agent already selected', async () => {
    agentsState = { agents: mockAgents, loading: false, error: null }
    const user = userEvent.setup()
    renderAt('/agents')

    await user.click(screen.getByRole('button', { name: 'Compare with other agents' }))

    expect(screen.getByTestId('location')).toHaveTextContent('/compare?ids=alpha')
    expect(screen.getByRole('table')).toBeInTheDocument()
  })
})
