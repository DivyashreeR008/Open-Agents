import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const catalog = vi.hoisted(() => ({ agents: [] }))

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

import HomePage from './HomePage'

const agents = [
  {
    id: 'brief-writer',
    name: 'Brief Writer',
    description: 'Turns notes into a short brief.',
    category: 'Writing',
    provider: 'openai',
    icon: 'Bot',
  },
  {
    id: 'research-digest',
    name: 'Research Digest',
    description: 'Summarises source notes.',
    category: 'Research',
    provider: 'anthropic',
    icon: 'Bot',
    inputs: [
      {
        id: 'interviews',
        label: 'Customer interview transcript',
        placeholder: 'Paste interview transcript lines',
        type: 'textarea',
      },
    ],
    exampleInputs: {
      interviews: 'A customer asked for a welcome email and clearer setup steps.',
    },
    systemPrompt: 'Keep quotes verbatim.',
  },
]

function renderPage(entries = ['/agents']) {
  return render(
    <MemoryRouter initialEntries={entries}>
      <HomePage />
    </MemoryRouter>
  )
}

function visibleAgents() {
  const list = screen.getByRole('list', { name: 'Agent catalogue, index view' })
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.querySelector('a')?.textContent || '')
}

function search(value) {
  fireEvent.change(screen.getByPlaceholderText(/search agents/i), { target: { value } })
}

describe('HomePage descriptive catalogue search', () => {
  beforeEach(() => {
    localStorage.clear()
    catalog.agents = agents
  })

  it('finds an agent by an example input phrase', () => {
    renderPage()
    search('welcome email')
    expect(visibleAgents()).toHaveLength(1)
    expect(visibleAgents()[0]).toContain('Research Digest')
  })

  it('finds an agent by an input field label', () => {
    renderPage()
    search('interview transcript')
    expect(visibleAgents()).toHaveLength(1)
    expect(visibleAgents()[0]).toContain('Research Digest')
  })

  it('hydrates a descriptive query from the URL', () => {
    renderPage(['/agents?q=verbatim'])
    expect(visibleAgents()).toHaveLength(1)
    expect(visibleAgents()[0]).toContain('Research Digest')
  })

  it('ranks a name match above description and incidental matches', () => {
    catalog.agents = [
      {
        id: 'incidental',
        name: 'Helper',
        description: 'Mentions abstract ideas only in passing',
        category: 'Writing',
        provider: 'openai',
        systemPrompt: 'Avoid quantum jargon.',
        icon: 'Bot',
      },
      {
        id: 'named',
        name: 'Quantum Planner',
        description: 'Plans small projects',
        category: 'Writing',
        provider: 'openai',
        icon: 'Bot',
      },
      {
        id: 'described',
        name: 'Project Helper',
        description: 'Builds a quantum-safe migration plan',
        category: 'Writing',
        provider: 'openai',
        icon: 'Bot',
      },
    ]
    renderPage()
    search('quantum')
    expect(visibleAgents().map((row) => row)).toEqual([
      expect.stringContaining('Quantum Planner'),
      expect.stringContaining('Project Helper'),
      expect.stringContaining('Helper'),
    ])
  })

  it('keeps catalogue order for equally ranked matches', () => {
    catalog.agents = [
      {
        id: 'second',
        name: 'First Helper',
        description: 'Handles payroll questions',
        category: 'Ops',
        provider: 'openai',
        icon: 'Bot',
      },
      {
        id: 'third',
        name: 'Second Helper',
        description: 'Answers payroll questions',
        category: 'Ops',
        provider: 'openai',
        icon: 'Bot',
      },
    ]
    renderPage()
    search('payroll')
    expect(visibleAgents()).toEqual([
      expect.stringContaining('First Helper'),
      expect.stringContaining('Second Helper'),
    ])
  })

  it('does not drown single-letter queries with interior letter matches', () => {
    catalog.agents = [
      {
        id: 'z1',
        name: 'Zeta Helper',
        description: 'Reviews logs',
        category: 'Ops',
        provider: 'openai',
        icon: 'Bot',
      },
      {
        id: 'a2',
        name: 'Alpha Helper',
        description: 'Writes copy',
        category: 'Ops',
        provider: 'openai',
        icon: 'Bot',
      },
    ]
    renderPage()
    search('a')
    expect(visibleAgents()).toHaveLength(1)
    expect(visibleAgents()[0]).toContain('Alpha Helper')
  })

  it('still matches punctuation queries such as C++ and parentheses', () => {
    catalog.agents = [
      {
        id: 'cpp-helper',
        name: 'C++ Memory Auditor',
        description: 'Finds leaks in (raw) *pointers* and C++ codebases',
        category: 'Engineering',
        provider: 'openai',
        icon: 'Bot',
      },
    ]
    renderPage()

    for (const value of ['c++', '(', '*']) {
      search(value)
      expect(visibleAgents()).toHaveLength(1)
      expect(visibleAgents()[0]).toContain('C++ Memory Auditor')
    }
  })

  it('explains descriptive matches on the rendered card', () => {
    renderPage()
    search('welcome email')
    const link = screen.getByRole('link', { name: /Research Digest/ })
    const descriptionId = link.getAttribute('aria-describedby')
    expect(document.getElementById(descriptionId)).toHaveTextContent(
      'Matches search "welcome email" in example inputs.'
    )
  })
})
