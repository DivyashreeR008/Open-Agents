import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const catalog = vi.hoisted(() => ({ agents: [] }))

const baseAgents = [
  {
    id: 'zebra',
    name: 'Zebra Agent',
    description: 'Handles payroll',
    category: 'Ops',
    provider: 'openai',
    createdAt: '2026-01-10',
    icon: 'Bot',
  },
  {
    id: 'alpha',
    name: 'alpha Agent',
    description: 'Builds reports',
    category: 'Design',
    provider: 'anthropic',
    createdAt: '2026-03-01',
    icon: 'Bot',
  },
  {
    id: 'middle',
    name: 'Middle Agent',
    description: 'Answers payroll',
    category: 'Ops',
    provider: 'openai',
    icon: 'Bot',
  },
  {
    id: 'beta',
    name: 'Beta Agent',
    description: 'Sorts files',
    category: 'Design',
    provider: 'openai',
    createdAt: '2026-02-15',
    icon: 'Bot',
  },
]

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({
    agents: catalog.agents,
    loading: false,
    catalogSize: catalog.agents.length,
  }),
}))

vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => ({
    favorites: [],
    isFavorite: () => false,
    toggleFavorite: vi.fn(),
  }),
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
vi.mock('../components/AgentCard', () => ({
  default: ({ agent }) => <div>{agent.name}</div>,
}))

import HomePage from './HomePage'

function LocationProbe() {
  const { search } = useLocation()
  return <output data-testid="location-search">{search}</output>
}

function renderPage(entry = '/agents') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <HomePage />
      <LocationProbe />
    </MemoryRouter>
  )
}

function visibleNames() {
  const list = screen.getByRole('list', { name: 'Agent catalogue, index view' })
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent)
}

function sortSelect() {
  return screen.getByRole('combobox', { name: /sort agents/i })
}

describe('HomePage catalogue sorting', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('OpenAgents_banner_dismissed', 'true')
    catalog.agents = baseAgents
  })

  it('defaults to catalogue order and exposes an accessible sort control', () => {
    renderPage()

    expect(sortSelect()).toHaveValue('default')
    expect(sortSelect()).toHaveDisplayValue('Default order')
    expect(visibleNames()).toEqual(['Zebra Agent', 'alpha Agent', 'Middle Agent', 'Beta Agent'])
  })

  it('sorts by name case-insensitively and stores the choice in the URL', () => {
    renderPage()

    fireEvent.change(sortSelect(), { target: { value: 'name' } })

    expect(sortSelect()).toHaveValue('name')
    expect(screen.getByTestId('location-search')).toHaveTextContent('sort=name')
    expect(visibleNames()).toEqual(['alpha Agent', 'Beta Agent', 'Middle Agent', 'Zebra Agent'])

    fireEvent.change(sortSelect(), { target: { value: 'default' } })
    expect(screen.getByTestId('location-search')).not.toHaveTextContent('sort=')
    expect(visibleNames()).toEqual(['Zebra Agent', 'alpha Agent', 'Middle Agent', 'Beta Agent'])
  })

  it('hydrates the sort from a shared URL and ignores invalid values', () => {
    const { unmount } = renderPage('/agents?sort=recent')
    expect(sortSelect()).toHaveValue('recent')
    expect(visibleNames()).toEqual(['alpha Agent', 'Beta Agent', 'Zebra Agent', 'Middle Agent'])
    unmount()

    renderPage('/agents?sort=bogus')
    expect(sortSelect()).toHaveValue('default')
    expect(visibleNames()).toEqual(['Zebra Agent', 'alpha Agent', 'Middle Agent', 'Beta Agent'])
  })

  it('sorts by local usage counts and reacts to analytics updates', () => {
    localStorage.setItem(
      'oa_analytics',
      JSON.stringify([
        { agentId: 'zebra' },
        { agentId: 'middle' },
        { agentId: 'zebra' },
        { agentId: 'middle' },
        { agentId: 'middle' },
        { agentId: 'alpha' },
      ])
    )
    renderPage('/agents?sort=usage')

    expect(visibleNames()).toEqual(['Middle Agent', 'Zebra Agent', 'alpha Agent', 'Beta Agent'])

    localStorage.setItem(
      'oa_analytics',
      JSON.stringify([
        { agentId: 'alpha' },
        { agentId: 'alpha' },
        { agentId: 'alpha' },
        { agentId: 'alpha' },
      ])
    )
    act(() => {
      window.dispatchEvent(new Event('oa_analytics_update'))
    })

    expect(visibleNames()).toEqual(['alpha Agent', 'Zebra Agent', 'Middle Agent', 'Beta Agent'])
  })

  it('keeps the active sort while combining category and search filters', () => {
    renderPage('/agents?sort=name&category=Ops')
    expect(visibleNames()).toEqual(['Middle Agent', 'Zebra Agent'])

    fireEvent.change(screen.getByPlaceholderText(/search agents/i), {
      target: { value: 'answers' },
    })

    expect(screen.getByTestId('location-search')).toHaveTextContent('sort=name')
    expect(screen.getByTestId('location-search')).toHaveTextContent('category=Ops')
    expect(screen.getByTestId('location-search')).toHaveTextContent('q=answers')
    expect(visibleNames()).toEqual(['Middle Agent'])
  })

  it('preserves sort when a category is selected from the rail', () => {
    renderPage('/agents?sort=name')

    const designButton = screen
      .getAllByText('Design')
      .find((node) => node.closest('button'))
      .closest('button')
    fireEvent.click(designButton)

    expect(screen.getByTestId('location-search')).toHaveTextContent('category=Design')
    expect(screen.getByTestId('location-search')).toHaveTextContent('sort=name')
    expect(visibleNames()).toEqual(['alpha Agent', 'Beta Agent'])
  })

  it('clears sort with the reset control', () => {
    renderPage('/agents?sort=name&category=Design')
    expect(visibleNames()).toEqual(['alpha Agent', 'Beta Agent'])

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))

    expect(sortSelect()).toHaveValue('default')
    expect(screen.getByTestId('location-search')).not.toHaveTextContent('sort=')
    expect(screen.getByTestId('location-search')).not.toHaveTextContent('category=')
    expect(visibleNames()).toEqual(['Zebra Agent', 'alpha Agent', 'Middle Agent', 'Beta Agent'])
  })

  it('resets the progressive window when the sort changes', () => {
    catalog.agents = Array.from({ length: 65 }, (_, index) => ({
      id: `agent-${index + 1}`,
      name: `Agent ${String(index + 1).padStart(2, '0')}`,
      description: `Description ${index + 1}`,
      category: 'Ops',
      provider: 'openai',
      createdAt: `2026-01-${String((index % 28) + 1).padStart(2, '0')}`,
      icon: 'Bot',
    }))
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /load 5 more/i }))
    expect(screen.getByText('Showing 65 of 65')).toBeInTheDocument()

    fireEvent.change(sortSelect(), { target: { value: 'name' } })

    expect(screen.getByText('Showing 60 of 65')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /load 5 more/i })).toBeInTheDocument()
  })
})
