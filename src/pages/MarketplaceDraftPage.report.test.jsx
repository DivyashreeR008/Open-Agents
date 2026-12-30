import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { readStoredList } from '../test/storageTestHelpers'

const state = vi.hoisted(() => ({
  draft: null,
  draftAgent: null,
  missing: [],
}))

vi.mock('../lib/marketplace', () => ({
  getDraft: () => state.draft,
  buildDraftAgent: () => state.draftAgent,
  getMissingDraftFields: () => state.missing,
  removeDraft: vi.fn(),
  loadListings: () => readStoredList('oa_marketplace_listings'),
}))

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents: [], loading: false }) }))
vi.mock('../components/AgentRunner', () => ({ default: () => <div>runner</div> }))

import MarketplaceDraftPage from './MarketplaceDraftPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/marketplace/drafts/d1']}>
      <Routes>
        <Route path="/marketplace/drafts/:id" element={<MarketplaceDraftPage />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  state.draft = {
    id: 'd1',
    sourceListingId: 'mkt_broken',
    name: 'Broken Pack (imported)',
    description: 'Fails on arrival',
    pendingCredentialFields: [],
  }
  state.draftAgent = null
  state.missing = []
})

describe('MarketplaceDraftPage reporting', () => {
  it('lets a user report a broken imported draft from its detail page', async () => {
    localStorage.setItem(
      'oa_marketplace_listings',
      JSON.stringify([
        {
          id: 'mkt_broken',
          name: 'Broken Pack',
          description: 'Fails on arrival',
          category: 'Research',
          author: 'Tester',
          config: {},
          sanitizedFields: [],
          importCount: 1,
          ratingTotal: 0,
          ratingCount: 0,
          reportCount: 0,
        },
      ])
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Report listing' }))
    const dialog = screen.getByRole('dialog', { name: 'Report listing' })
    await user.click(within(dialog).getByLabelText(/Broken or fails on import/i))
    await user.click(within(dialog).getByRole('button', { name: 'Submit report' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Report submitted (Broken or fails on import). Thank you for flagging this listing.'
    )
    expect(screen.getByRole('button', { name: 'Reported' })).toBeInTheDocument()
    expect(readStoredList('oa_marketplace_listings')[0].reportCount).toBe(1)
  })
})
