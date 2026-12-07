import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const catalogState = vi.hoisted(() => ({ agents: [] }))

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({
    agents: catalogState.agents,
    loading: false,
    catalogSize: catalogState.agents.length,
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

import HomePage from './HomePage'

function buildAgents(count) {
  return Array.from({ length: count }, (_, idx) => {
    if (idx === 0) {
      return {
        id: 'cpp-analyzer',
        name: 'C++ Memory Auditor',
        description: 'Finds leaks in (raw) *pointers* and C++ codebases',
        category: 'Engineering',
        provider: 'openai',
        icon: 'Bot',
        systemPrompt: 'Audit C++ code.',
      }
    }
    return {
      id: `agent-${idx}`,
      name: `Catalogue Agent ${idx}`,
      description: `Handles task number ${idx} reliably`,
      category: idx % 2 === 0 ? 'Productivity' : 'Design',
      provider: idx % 3 === 0 ? 'anthropic' : 'gemini',
      icon: 'Bot',
      systemPrompt: `System prompt ${idx}`,
    }
  })
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/agents']}>
      <HomePage />
    </MemoryRouter>
  )
}

describe('HomePage search highlighting & 870+ agent performance', () => {
  beforeEach(() => {
    localStorage.clear()
    catalogState.agents = buildAgents(900)
  })

  it('highlights tricky regex inputs in both index and grid views', () => {
    renderHome()
    const search = screen.getByPlaceholderText(/search agents/i)

    for (const query of ['c++', '(', '*']) {
      fireEvent.change(search, { target: { value: query } })
      const link = screen.getByRole('link', { name: /C\+\+ Memory Auditor/ })
      const marks = [...link.querySelectorAll('mark')]
      expect(marks.length).toBeGreaterThan(0)
      expect(marks.every((m) => m.textContent.toLowerCase() === query)).toBe(true)
    }

    fireEvent.click(screen.getByRole('button', { name: /grid view/i }))
    fireEvent.change(search, { target: { value: 'engineering' } })
    const gridLink = screen.getByRole('link', { name: /C\+\+ Memory Auditor/ })
    expect([...gridLink.querySelectorAll('mark')].map((m) => m.textContent)).toEqual([
      'Engineering',
    ])
  })

  it('filters and highlights across 900 agents while keeping progressive DOM capping', () => {
    renderHome()
    const search = screen.getByPlaceholderText(/search agents/i)

    // Unfiltered view caps DOM rows to the progressive page size (60) even with 900 agents.
    expect(screen.getAllByRole('listitem')).toHaveLength(60)
    expect(screen.getByText('Showing 60 of 900')).toBeInTheDocument()

    // Filtering across 900 agents narrows results and highlights matches cleanly.
    fireEvent.change(search, { target: { value: 'Productivity' } })
    expect(screen.getAllByRole('listitem')).toHaveLength(60)
    expect(screen.getByText('Showing 60 of 449')).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'Catalogue Agent 88' } })
    expect(screen.getByRole('link', { name: /Catalogue Agent 880/ })).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'c++' } })
    const link = screen.getByRole('link', { name: /C\+\+ Memory Auditor/ })
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect([...link.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['C++', 'C++'])
  })
})
