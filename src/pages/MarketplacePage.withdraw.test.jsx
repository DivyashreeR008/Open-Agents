import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import MarketplacePage from './MarketplacePage'
import MarketplaceDraftsPage from './MarketplaceDraftsPage'
import MarketplaceDraftPage from './MarketplaceDraftPage'
import { expectNoA11yViolations } from '../test/a11y'

vi.mock('../components/AgentRunner', () => ({
  default: ({ agent }) => <div data-testid="runner">{agent.name}</div>,
}))
vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({
    agents: [
      { id: 'summarizer', name: 'Summarizer', provider: 'openai', systemPrompt: 'p', inputs: [] },
    ],
    loading: false,
    error: null,
  }),
}))

const LISTINGS_KEY = 'oa_marketplace_listings'
const DRAFTS_KEY = 'oa_marketplace_drafts'

const listing = (id, name, overrides = {}) => ({
  id,
  name,
  description: `${name} description`,
  tags: [],
  category: 'Research',
  readme: '',
  author: 'Tester',
  config: { baseAgentId: 'summarizer', provider: 'openai' },
  sanitizedFields: [],
  importCount: 0,
  ratingTotal: 0,
  ratingCount: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const renderApp = (path = '/marketplace') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/marketplace" element={<MarketplacePage />} />
        <Route path="/marketplace/drafts" element={<MarketplaceDraftsPage />} />
        <Route path="/marketplace/drafts/:id" element={<MarketplaceDraftPage />} />
      </Routes>
    </MemoryRouter>
  )

describe('withdrawing a marketplace listing', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([listing('a', 'Alpha'), listing('b', 'Beta')])
    )
  })
  afterEach(() => vi.restoreAllMocks())

  it('asks for confirmation and removes nothing until it is given', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('button', { name: 'Withdraw Alpha from the marketplace' }))

    const dialog = screen.getByRole('alertdialog', { name: /Withdraw "Alpha"\?/ })
    expect(dialog).toHaveAccessibleDescription(/removed from the marketplace right away/)
    expect(within(dialog).getByText('No drafts were imported from it.')).toBeInTheDocument()
    // The page behind the dialog is inert, so look it up including hidden nodes.
    expect(screen.getByRole('heading', { name: 'Alpha', hidden: true })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(LISTINGS_KEY))).toHaveLength(2)
  })

  it('puts focus on the safe choice, and Escape keeps the listing and returns focus', async () => {
    const user = userEvent.setup()
    renderApp()
    const opener = screen.getByRole('button', { name: 'Withdraw Alpha from the marketplace' })

    await user.click(opener)
    expect(screen.getByRole('button', { name: 'Keep listing' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('removes the listing immediately on confirm and announces it', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('button', { name: 'Withdraw Alpha from the marketplace' }))
    await user.click(screen.getByRole('button', { name: 'Withdraw listing' }))

    expect(screen.queryByRole('heading', { name: 'Alpha' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Beta' })).toBeInTheDocument()
    expect(screen.getByText('Withdrew "Alpha" from the marketplace.')).toBeInTheDocument()
    expect(screen.getByText('1 of 1 listing')).toHaveFocus()
    expect(JSON.parse(localStorage.getItem(LISTINGS_KEY)).map((l) => l.id)).toEqual(['b'])
  })

  it('tells the user how many imported drafts survive, and marks them afterwards', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getAllByRole('button', { name: 'Import' })[0])
    const draftId = JSON.parse(localStorage.getItem(DRAFTS_KEY))[0].id

    await user.click(screen.getByRole('button', { name: 'Withdraw Alpha from the marketplace' }))
    const dialog = screen.getByRole('alertdialog')
    expect(
      within(dialog).getByText(/1 draft you already imported from it keeps working/)
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw listing' }))

    expect(
      screen.getByText('Withdrew "Alpha". 1 imported draft keeps working.')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /My drafts/ }))
    expect(screen.getByText('From a withdrawn listing. This copy still works.')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Open' }))
    expect(screen.getByTestId('runner')).toBeInTheDocument()
    expect(screen.getByText(/has been withdrawn from the marketplace/)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(DRAFTS_KEY))[0].id).toBe(draftId)
  })

  it('says so and keeps the listing when storage refuses the write', async () => {
    const user = userEvent.setup()
    renderApp()
    const realSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === LISTINGS_KEY) throw new Error('quota')
      return realSetItem.call(this, key, value)
    })

    await user.click(screen.getByRole('button', { name: 'Withdraw Alpha from the marketplace' }))
    await user.click(screen.getByRole('button', { name: 'Withdraw listing' }))

    expect(screen.getByText(/Withdrawing failed because browser storage/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeInTheDocument()
  })

  it('handles a listing that vanished while the dialog was open', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByRole('button', { name: 'Withdraw Alpha from the marketplace' }))
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([listing('b', 'Beta')]))

    await user.click(screen.getByRole('button', { name: 'Withdraw listing' }))

    expect(screen.getByText('"Alpha" was already gone from the marketplace.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Alpha' })).not.toBeInTheDocument()
  })

  it('has no accessibility violations with the dialog open', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByRole('button', { name: 'Withdraw Alpha from the marketplace' }))
    await expectNoA11yViolations(document.body)
  })
})
