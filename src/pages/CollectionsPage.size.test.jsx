import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  useCollections: vi.fn(),
  useAgents: vi.fn(),
}))

vi.mock('../lib/useCollections', async (importOriginal) => ({
  ...(await importOriginal()),
  useCollections: mocks.useCollections,
}))
vi.mock('../lib/useAgents', () => ({ useAgents: mocks.useAgents }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../lib/useFlashNotice', () => ({
  useFlashNotice: () => ({ notice: null, flash: vi.fn() }),
}))

import CollectionsPage from './CollectionsPage'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useCollections.mockReturnValue({
    collections: [
      { id: 'all-agents', name: 'All Agents', agentIds: [] },
      { id: 'research', name: 'Research', agentIds: ['a1', 'gone'] },
    ],
    createCollection: vi.fn(),
    deleteCollection: vi.fn(),
    renameCollection: vi.fn(),
    importCollection: vi.fn(),
    duplicateCollection: vi.fn(),
  })
  mocks.useAgents.mockReturnValue({
    agents: [{ id: 'a1', name: 'Agent One' }],
    loading: false,
    error: null,
  })
})

describe('CollectionsPage canonical collection size', () => {
  it('shows stored capacity and the unavailable share on the list card', () => {
    render(
      <MemoryRouter>
        <CollectionsPage />
      </MemoryRouter>
    )

    expect(screen.getByText('2 agents · 1 unavailable')).toBeInTheDocument()
    expect(screen.getByText('Agent One')).toBeInTheDocument()
  })
})
