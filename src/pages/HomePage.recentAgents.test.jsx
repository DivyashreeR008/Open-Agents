import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const agents = Array.from({ length: 9 }, (_, index) => ({
  id: `agent-${index + 1}`,
  name: `Trail Agent ${index + 1}`,
  description: 'Something useful',
  category: 'Engineering',
  provider: 'openai',
  icon: 'Bot',
  systemPrompt: 'Be helpful.',
}))

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({ agents, loading: false, catalogSize: agents.length }),
}))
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
  getGlobalKeys: () => ({ openai: 'stored-key', anthropic: '', gemini: '', openrouter: '' }),
}))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: () => {} }))

import HomePage from './HomePage'

const RECENT_IDS = ['agent-8', 'agent-7', 'agent-6', 'agent-5', 'agent-4', 'agent-3', 'agent-2']

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/agents']}>
      <HomePage />
    </MemoryRouter>
  )
}

function recentGroup() {
  return screen.getByRole('group', { name: 'Recent agents' })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('recentAgents', JSON.stringify(RECENT_IDS))
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('HomePage recent agents trail', () => {
  it('previews six visits and offers the rest through a labelled disclosure', () => {
    renderPage()

    const group = recentGroup()
    expect(within(group).getByText('Trail Agent 8')).toBeInTheDocument()
    expect(within(group).getByText('Trail Agent 3')).toBeInTheDocument()
    expect(within(group).queryByText('Trail Agent 2')).not.toBeInTheDocument()

    const toggle = within(group).getByRole('button', { name: 'See all 7' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('expands to the full trail with per-entry removal and a stated retention rule', () => {
    renderPage()

    fireEvent.click(within(recentGroup()).getByRole('button', { name: 'See all 7' }))

    const group = recentGroup()
    expect(within(group).getByText('Trail Agent 2')).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(
      within(group).getByRole('button', { name: 'Remove Trail Agent 5 from recent agents' })
    ).toBeInTheDocument()
    expect(within(group).getByText(/20 most recently opened agents/)).toBeInTheDocument()
  })

  it('removes one visit without touching the others', () => {
    renderPage()
    fireEvent.click(within(recentGroup()).getByRole('button', { name: 'See all 7' }))

    fireEvent.click(
      within(recentGroup()).getByRole('button', { name: 'Remove Trail Agent 6 from recent agents' })
    )

    const group = recentGroup()
    expect(within(group).queryByText('Trail Agent 6')).not.toBeInTheDocument()
    expect(within(group).getByText('Trail Agent 7')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('recentAgents'))).toEqual([
      'agent-8',
      'agent-7',
      'agent-5',
      'agent-4',
      'agent-3',
      'agent-2',
    ])
  })

  it('clears the trail from the expanded view', () => {
    renderPage()
    fireEvent.click(within(recentGroup()).getByRole('button', { name: 'See all 7' }))

    fireEvent.click(within(recentGroup()).getByRole('button', { name: 'Clear recent agents' }))

    expect(screen.queryByRole('group', { name: 'Recent agents' })).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('recentAgents'))).toEqual([])
  })
})
