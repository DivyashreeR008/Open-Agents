import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const agents = [
  {
    id: 'eng-1',
    name: 'API Architect',
    description: 'Designs backend systems',
    category: 'Engineering',
    provider: 'openai',
    icon: 'Bot',
    systemPrompt: 'Design APIs.',
  },
  {
    id: 'eng-2',
    name: 'Code Reviewer',
    description: 'Reviews pull requests',
    category: 'Engineering',
    provider: 'anthropic',
    icon: 'Bot',
    systemPrompt: 'Review code.',
  },
  {
    id: 'des-1',
    name: 'Palette Helper',
    description: 'Builds colour systems',
    category: 'Design',
    provider: 'openai',
    icon: 'Palette',
    systemPrompt: 'Pick colours.',
  },
]

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents, loading: false }) }))
vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => ({ favorites: [], isFavorite: () => false, toggleFavorite: vi.fn() }),
}))
vi.mock('../lib/useHistory', () => ({
  useHistory: () => ({ history: [], deleteRun: vi.fn(), clearHistory: vi.fn() }),
}))
vi.mock('../lib/useCollections', () => ({
  DEFAULT_COLLECTION_ID: 'all',
  useCollections: () => ({
    collections: [],
    getAgentCollectionId: () => 'all',
    moveAgentToCollection: () => ({ ok: true }),
  }),
}))
vi.mock('../lib/globalKeys', () => ({
  getGlobalKeys: () => ({ openai: 'k', anthropic: '', gemini: '', openrouter: '' }),
}))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: () => {} }))
vi.mock('../hooks/useKeyboardShortcuts', () => ({ useKeyboardShortcuts: () => {} }))

import HomePage from './HomePage'
import Sidebar from '../components/Sidebar'
import MarketplacePage from './MarketplacePage'
import { publishAgent } from '../lib/marketplace'

beforeEach(() => {
  localStorage.clear()
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query === '(min-width: 1024px)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})

describe('Category size visibility (#254)', () => {
  it('shows category sizes upfront including 0-count categories and updates them with search/provider filters', () => {
    render(
      <MemoryRouter initialEntries={['/agents']}>
        <HomePage />
      </MemoryRouter>
    )

    const engButton = screen
      .getAllByText('Engineering')
      .find((el) => el.closest('button'))
      .closest('button')
    const designButton = screen
      .getAllByText('Design')
      .find((el) => el.closest('button'))
      .closest('button')
    const gamingButton = screen
      .getAllByText('Gaming')
      .find((el) => el.closest('button'))
      .closest('button')

    expect(engButton).toHaveTextContent('2')
    expect(designButton).toHaveTextContent('1')
    expect(gamingButton).toHaveTextContent('0')

    // Apply provider filter -> counts on the category rail update immediately
    const anthropicButton = screen
      .getAllByText('Anthropic')
      .find((el) => el.closest('button'))
      .closest('button')
    fireEvent.click(anthropicButton)

    expect(engButton).toHaveTextContent('1')
    expect(designButton).toHaveTextContent('0')

    // Apply search filter -> counts reflect matching subset
    fireEvent.change(screen.getByPlaceholderText(/search agents/i), {
      target: { value: 'zzzz-unmatched' },
    })
    expect(engButton).toHaveTextContent('0')
  })

  it('shows empty categories with 0 count honestly in the Sidebar when unfiltered', () => {
    render(
      <MemoryRouter initialEntries={['/agents']}>
        <Sidebar open onClose={() => {}} />
      </MemoryRouter>
    )

    const gamingToggle = screen.getByRole('button', { name: /Gaming/ })
    expect(gamingToggle).toHaveTextContent('0')
  })

  it('displays listing counts per category option in MarketplacePage and updates them on search', () => {
    publishAgent({
      name: 'SQL Optimizer',
      description: 'Tunes Postgres queries',
      category: 'Data Processing',
      author: 'Tester',
      config: { baseAgentId: 'eng-1', provider: 'openai', systemPrompt: 'Optimize SQL.' },
    })

    render(
      <MemoryRouter initialEntries={['/marketplace']}>
        <MarketplacePage />
      </MemoryRouter>
    )

    const categorySelect = screen.getByLabelText('Filter by category')
    expect(categorySelect).toHaveTextContent('All categories (1)')
    expect(categorySelect).toHaveTextContent('Data Processing (1)')
    expect(categorySelect).toHaveTextContent('Content Generation (0)')

    fireEvent.change(screen.getByLabelText('Search marketplace'), {
      target: { value: 'nonexistent-query' },
    })

    expect(categorySelect).toHaveTextContent('All categories (0)')
    expect(categorySelect).toHaveTextContent('Data Processing (0)')
  })
})
