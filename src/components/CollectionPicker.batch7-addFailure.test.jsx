import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ addAgentToCollection: vi.fn(), moveAgentToCollection: vi.fn() }))

vi.mock('../lib/useCollections', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useCollections: () => ({
      collections: [{ id: 'c1', name: 'Research', agentIds: [] }],
      createCollection: vi.fn(),
      addAgentToCollection: mocks.addAgentToCollection,
      moveAgentToCollection: mocks.moveAgentToCollection,
      getAgentCollectionId: () => null,
      isAgentInCollection: () => false,
    }),
  }
})

import CollectionPicker from './CollectionPicker'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.addAgentToCollection.mockReturnValue({
    ok: false,
    error: 'Collections can contain up to 15 agents.',
  })
  mocks.moveAgentToCollection.mockReturnValue({
    ok: false,
    error: 'Collections can contain up to 15 agents.',
  })
})

describe('CollectionPicker moving to an existing collection', () => {
  it('surfaces the failure returned by moveAgentToCollection', () => {
    render(<CollectionPicker agentId="a1" onClose={() => {}} />)

    fireEvent.click(screen.getByRole('button', { name: /Research/ }))

    expect(mocks.moveAgentToCollection).toHaveBeenCalledWith('a1', 'c1')
    expect(screen.getByText('Collections can contain up to 15 agents.')).toBeInTheDocument()
  })
})
