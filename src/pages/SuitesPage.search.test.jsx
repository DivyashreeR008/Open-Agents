import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({ useApiKey: vi.fn(), generateCustomSuite: vi.fn() }))

vi.mock('../lib/useApiKey', () => ({ useApiKey: mocks.useApiKey }))
vi.mock('../lib/customSuiteGenerator', () => ({ generateCustomSuite: mocks.generateCustomSuite }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../components/ApiKeyBar', () => ({ default: () => null }))
vi.mock('../components/SuiteWizard', () => ({
  default: ({ suite, onBack }) => (
    <div>
      Wizard for {suite.name}
      <button onClick={onBack}>Leave suite</button>
    </div>
  ),
}))

import SuitesPage from './SuitesPage'
import { AgentsContext } from '../lib/useAgents'
import { suites } from '../suites/suitesData'
import { expectNoA11yViolations } from '../test/a11y'

function renderPage(agents = []) {
  return render(
    <AgentsContext.Provider value={{ agents }}>
      <MemoryRouter>
        <SuitesPage />
      </MemoryRouter>
    </AgentsContext.Provider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useApiKey.mockReturnValue({
    provider: 'openai',
    setProvider: vi.fn(),
    apiKey: 'sk-test',
    setApiKey: vi.fn(),
    saveForSession: false,
    setSaveForSession: vi.fn(),
  })
})

describe('SuitesPage search and filtering', () => {
  it('shows the full count and hides the clear button when the query is empty', () => {
    renderPage()
    const count = screen.getByText(`${suites.length} of ${suites.length} suites`)
    expect(count).toBeInTheDocument()
    expect(count).toHaveAttribute('aria-live', 'polite')
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()
  })

  it('filters suites case-insensitively by suite name', () => {
    renderPage()
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: 'SECURITY' } })

    expect(screen.getByRole('heading', { name: 'Security & Web3 Suite' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Developer Suite' })).not.toBeInTheDocument()
    expect(screen.getByText(`1 of ${suites.length} suites`)).toBeInTheDocument()
  })

  it('filters suites by description text', () => {
    renderPage()
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: 'ml models' } })

    expect(screen.getByRole('heading', { name: 'Data & AI Suite' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Sales Suite' })).not.toBeInTheDocument()
    expect(screen.getByText(`1 of ${suites.length} suites`)).toBeInTheDocument()
  })

  it('filters suites by agent id and humanized fallback name', () => {
    renderPage()
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: 'solidity-code-reviewer' } })
    expect(screen.getByRole('heading', { name: 'Security & Web3 Suite' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Developer Suite' })).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'solidity code reviewer' } })
    expect(screen.getByRole('heading', { name: 'Security & Web3 Suite' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Developer Suite' })).not.toBeInTheDocument()
  })

  it('filters suites by resolved display name from AgentsContext', () => {
    renderPage([{ id: 'solidity-code-reviewer', name: 'Smart Contract Sentinel' }])
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: 'sentinel' } })

    expect(screen.getByRole('heading', { name: 'Security & Web3 Suite' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Developer Suite' })).not.toBeInTheDocument()
  })

  it('keeps all suites visible for whitespace-only input while showing the clear button', () => {
    renderPage()
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: '   ' } })

    expect(screen.getByText(`${suites.length} of ${suites.length} suites`)).toBeInTheDocument()
    const clearButton = screen.getByRole('button', { name: 'Clear search' })
    fireEvent.click(clearButton)
    expect(search).toHaveValue('')
  })

  it('clears the search query from the inline clear button', () => {
    renderPage()
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: 'security' } })
    expect(screen.getByText(`1 of ${suites.length} suites`)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(search).toHaveValue('')
    expect(screen.getByText(`${suites.length} of ${suites.length} suites`)).toBeInTheDocument()
    for (const suite of suites) {
      expect(screen.getByRole('heading', { name: suite.name })).toBeInTheDocument()
    }
  })

  it('renders an empty state with a clear action when no suites match', () => {
    renderPage()
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: 'zzzz-no-such-suite' } })

    expect(screen.getByText(`0 of ${suites.length} suites`)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No suites found' })).toBeInTheDocument()
    expect(screen.getByText(/No curated suites match "zzzz-no-such-suite"/)).toBeInTheDocument()

    const clearButtons = screen.getAllByRole('button', { name: 'Clear search' })
    fireEvent.click(clearButtons[clearButtons.length - 1])

    expect(search).toHaveValue('')
    expect(screen.getByText(`${suites.length} of ${suites.length} suites`)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'No suites found' })).not.toBeInTheDocument()
  })

  it('still opens the suite wizard from a filtered suite card', () => {
    renderPage()
    const search = screen.getByLabelText('Search suites')

    fireEvent.change(search, { target: { value: 'security' } })
    fireEvent.click(
      screen.getByRole('heading', { name: 'Security & Web3 Suite' }).closest('button')
    )

    expect(screen.getByText('Wizard for Security & Web3 Suite')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Leave suite' }))
    expect(screen.getByRole('heading', { name: 'Suites' })).toBeInTheDocument()
  })

  it('has no accessibility violations in browse, filtered, and empty states', async () => {
    const { container } = renderPage()
    await expectNoA11yViolations(container)

    const search = screen.getByLabelText('Search suites')
    fireEvent.change(search, { target: { value: 'developer' } })
    await expectNoA11yViolations(container)

    fireEvent.change(search, { target: { value: 'nonexistent-query' } })
    await expectNoA11yViolations(container)
  })
})
