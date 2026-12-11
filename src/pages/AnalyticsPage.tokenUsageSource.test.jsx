import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Reported and estimated token counts must be distinguishable on the
// analytics page (#35).
const state = vi.hoisted(() => ({ spendRuns: [], totalSpend: 0 }))

vi.mock('../lib/useAnalytics', () => ({
  useAnalytics: () => ({
    stats: {
      totalRuns: 0,
      uniqueAgents: 0,
      favoriteProvider: null,
      currentStreak: 0,
      longestStreak: 0,
      avgRunsPerDay: 0,
      mostProductiveDay: null,
      topAgents: [],
      providerDistribution: [],
      categoryDistribution: [],
      dailyRuns: [],
      heatmapData: [],
      recentRuns: [],
    },
    clearAnalytics: vi.fn(),
  }),
}))
vi.mock('../lib/useSessionSpend', () => ({
  useSessionSpend: () => ({ runs: state.spendRuns, totalSpend: state.totalSpend }),
}))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import AnalyticsPage from './AnalyticsPage'

const run = (overrides) => ({
  model: 'gpt-4o',
  inputTokens: 1000,
  outputTokens: 500,
  totalCost: 0.004,
  timestamp: 1,
  ...overrides,
})

function renderPage(runs) {
  state.spendRuns = runs
  state.totalSpend = 0.008
  render(
    <MemoryRouter>
      <AnalyticsPage />
    </MemoryRouter>
  )
  return screen.getByRole('region', { name: 'Recent session runs, scrollable' })
}

beforeEach(() => {
  state.spendRuns = []
})

describe('AnalyticsPage token usage source', () => {
  it('labels each run as reported or estimated and says how many are estimates', () => {
    const list = renderPage([
      run({ usageSource: 'reported', inputTokens: 1234, outputTokens: 567 }),
      run({ usageSource: 'estimated' }),
    ])

    const [reported, estimated] = within(list).getAllByRole('listitem')
    expect(reported).toHaveTextContent('1,234 in · 567 out · reported')
    expect(estimated).toHaveTextContent('1,000 in · 500 out · estimated')
    expect(
      within(reported).getByText(
        'gpt-4o: 1,234 input tokens, 567 output tokens (reported by the provider), estimated cost $0.004'
      )
    ).toBeInTheDocument()
    expect(screen.getByText(/^1 of 2 runs use estimated token counts/)).toBeInTheDocument()
  })

  it('treats runs recorded before usage was reported as estimates', () => {
    const list = renderPage([run({})])
    expect(within(list).getByRole('listitem')).toHaveTextContent('· estimated')
    expect(
      screen.getByText('Token counts are estimates (about 4 characters per token).')
    ).toBeInTheDocument()
  })

  it('adds no estimate note when every run was reported', () => {
    renderPage([run({ usageSource: 'reported' })])
    expect(screen.queryByText(/estimated token counts|are estimates/)).toBeNull()
  })
})
