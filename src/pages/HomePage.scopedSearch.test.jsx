import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const agents = [
  {
    id: 'alpha',
    name: 'Alpha Agent',
    description: 'Writes helper scripts',
    category: 'Engineering',
    provider: 'openai',
    icon: 'Bot',
    systemPrompt: 'Be helpful.',
  },
  {
    id: 'beta',
    name: 'Beta Agent',
    description: 'Writes design docs',
    category: 'Design',
    provider: 'anthropic',
    icon: 'Palette',
    systemPrompt: 'Be clear.',
  },
  {
    id: 'gamma',
    name: 'Gamma Agent',
    description: 'Writes marketing notes',
    category: 'Marketing',
    provider: 'openai',
    icon: 'Sparkles',
    systemPrompt: 'Be concise.',
  },
]

const state = vi.hoisted(() => ({
  favorites: [],
  collections: [],
}))

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({ agents, loading: false, catalogSize: agents.length }),
}))

vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => ({
    favorites: state.favorites,
    isFavorite: (id) => state.favorites.includes(id),
    toggleFavorite: vi.fn(),
  }),
}))

vi.mock('../lib/useHistory', () => ({
  useHistory: () => ({ history: [], deleteRun: vi.fn(), clearHistory: vi.fn() }),
}))

vi.mock('../lib/useCollections', () => ({
  DEFAULT_COLLECTION_ID: 'all-agents',
  useCollections: () => ({
    collections: state.collections,
    getAgentCollectionId: () => 'all-agents',
    moveAgentToCollection: () => ({ ok: true }),
  }),
}))

vi.mock('../lib/globalKeys', () => ({
  getGlobalKeys: () => ({ openai: 'k', anthropic: '', gemini: '', openrouter: '' }),
}))

vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: () => {} }))
vi.mock('../hooks/useKeyboardShortcuts', () => ({ useKeyboardShortcuts: () => {} }))

import HomePage from './HomePage'

function LocationProbe() {
  const { search } = useLocation()
  return <output data-testid="location-search">{search}</output>
}

function renderPage(initialEntry = '/agents') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <HomePage />
      <LocationProbe />
    </MemoryRouter>
  )
}

describe('HomePage scoped search (#250)', () => {
  beforeEach(() => {
    localStorage.clear()
    state.favorites = ['alpha', 'beta']
    state.collections = [
      { id: 'all-agents', name: 'All Agents', agentIds: [], isDefault: true },
      { id: 'design-picks', name: 'Design picks', agentIds: ['beta'] },
    ]
  })

  it('scopes searches to favorites without leaving the catalogue and shows active scope', () => {
    renderPage()

    fireEvent.change(screen.getByPlaceholderText(/search agents/i), {
      target: { value: 'Writes' },
    })
    expect(screen.getByText('Gamma Agent')).toBeInTheDocument()

    const scopeGroup = screen.getByRole('group', { name: 'Filter by scope' })
    fireEvent.click(within(scopeGroup).getByRole('button', { name: /Favorites/i }))

    expect(screen.getByTestId('location-search')).toHaveTextContent('q=Writes')
    expect(screen.getByTestId('location-search')).toHaveTextContent('scope=favorites')
    expect(screen.getByRole('heading', { level: 1, name: 'Favorite agents' })).toBeInTheDocument()
    expect(screen.getByTestId('active-scope-indicator')).toHaveTextContent('Scope: Favorites')
    expect(screen.getByText('Alpha Agent')).toBeInTheDocument()
    expect(screen.getByText('Beta Agent')).toBeInTheDocument()
    expect(screen.queryByText('Gamma Agent')).not.toBeInTheDocument()
  })

  it('composes collection scope with search, category, and provider filters', () => {
    renderPage('/agents?q=Writes&provider=anthropic')

    const scopeGroup = screen.getByRole('group', { name: 'Filter by scope' })
    fireEvent.click(within(scopeGroup).getByRole('button', { name: /Design picks/i }))

    expect(screen.getByTestId('location-search')).toHaveTextContent('q=Writes')
    expect(screen.getByTestId('location-search')).toHaveTextContent('provider=anthropic')
    expect(screen.getByTestId('location-search')).toHaveTextContent('collection=design-picks')
    expect(screen.getByTestId('active-scope-indicator')).toHaveTextContent('Scope: Design picks')
    expect(screen.getByText('Beta Agent')).toBeInTheDocument()
    expect(screen.queryByText('Alpha Agent')).not.toBeInTheDocument()

    fireEvent.click(within(scopeGroup).getByRole('button', { name: /All agents/i }))

    expect(screen.getByTestId('location-search')).toHaveTextContent('q=Writes')
    expect(screen.getByTestId('location-search')).toHaveTextContent('provider=anthropic')
    expect(screen.getByTestId('location-search')).not.toHaveTextContent('collection=')
    expect(screen.queryByTestId('active-scope-indicator')).toBeNull()
  })

  it('explains an empty favorites scope and lets the user return to all agents', () => {
    state.favorites = []
    renderPage('/agents?scope=favorites')

    expect(screen.getByRole('heading', { name: 'No favorite agents yet' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all agents' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Agents' })).toBeInTheDocument()
    expect(screen.getByText('Gamma Agent')).toBeInTheDocument()
  })
})
