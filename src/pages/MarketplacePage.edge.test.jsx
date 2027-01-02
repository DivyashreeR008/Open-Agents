import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import MarketplacePage from './MarketplacePage'

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({
    agents: [
      {
        id: 'a1',
        name: 'Summarizer',
        description: 'Summarizes text',
        category: 'Research',
        provider: 'openai',
        systemPrompt: 'Summarize.',
        outputType: 'text',
      },
      {
        id: 'a2',
        name: 'Translator',
        description: 'Translates text',
        category: 'Content Generation',
        provider: 'openai',
        systemPrompt: 'Translate.',
      },
    ],
    loading: false,
    error: null,
  }),
}))

const LISTINGS_KEY = 'oa_marketplace_listings'

const seedListing = (overrides = {}) => ({
  id: 'mkt_edge',
  name: 'Edge Agent',
  description: 'An edge-case listing',
  tags: ['edge'],
  category: 'Research',
  readme: '',
  author: 'Tester',
  config: { provider: 'openai' },
  sanitizedFields: [],
  importCount: 0,
  ratingTotal: 0,
  ratingCount: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const headingNames = () =>
  screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('MarketplacePage filter and picker edges', () => {
  it('shows a filter-specific empty state and restores listings when filters clear', async () => {
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([
        seedListing({ id: 'mkt_alpha', name: 'Alpha', category: 'Research' }),
        seedListing({ id: 'mkt_beta', name: 'Beta', category: 'Data Processing' }),
      ])
    )
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <MarketplacePage />
      </MemoryRouter>
    )

    expect(screen.getByText('2 of 2 listings')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Search marketplace'), 'zzz')

    expect(screen.getByText('No agents match your filters.')).toBeInTheDocument()
    expect(screen.getByText('Try a different search term or category.')).toBeInTheDocument()
    expect(screen.getByText('0 of 2 listings')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Search marketplace'))
    expect(headingNames()).toEqual(['Alpha', 'Beta'])

    await user.selectOptions(screen.getByLabelText('Filter by category'), 'Data Processing')
    expect(headingNames()).toEqual(['Beta'])
    expect(screen.getByText('1 of 2 listings')).toBeInTheDocument()
  })

  it('labels unreadable or missing publication dates without inventing tags', () => {
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([
        seedListing({ id: 'mkt_blank', name: 'Blank Date', publishedAt: '', tags: [] }),
        seedListing({ id: 'mkt_bad', name: 'Bad Date', publishedAt: 'not-a-date', tags: [] }),
      ])
    )

    render(
      <MemoryRouter>
        <MarketplacePage />
      </MemoryRouter>
    )

    expect(screen.getAllByText('Published date unknown')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Blank Date' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bad Date' })).toBeInTheDocument()
    expect(screen.queryByText('edge')).not.toBeInTheDocument()
  })

  it('keeps a selected agent available when the picker search hides it', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <MarketplacePage />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: /publish to marketplace/i }))
    const dialog = await screen.findByRole('dialog', { name: /publish agent to marketplace/i })
    const combobox = within(dialog).getByRole('combobox', { name: 'Agent to publish' })

    await user.click(combobox)
    await user.click(within(dialog).getByRole('option', { name: /Summarizer/i }))
    await user.type(combobox, 'translator')

    expect(dialog.querySelector('[data-selected-agent="a1"]')).toHaveTextContent('Summarizer')
    expect(within(dialog).getByRole('option', { name: /Translator/i })).toBeInTheDocument()

    await user.clear(combobox)
    await user.type(combobox, 'zzz')

    expect(within(dialog).getByRole('listbox')).toHaveTextContent('No matching agents')
    expect(dialog.querySelector('[data-selected-agent="a1"]')).toHaveTextContent('Summarizer')
  })
})
