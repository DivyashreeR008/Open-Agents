import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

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
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import AnalyticsPage from './AnalyticsPage'

function seed(total, limit) {
  localStorage.setItem(
    'oa_session_spend',
    JSON.stringify({
      runs: [
        {
          model: 'gpt-4o-mini',
          inputTokens: 10,
          outputTokens: 5,
          inputCost: total,
          outputCost: 0,
          totalCost: total,
          timestamp: 1,
        },
      ],
      totalSpend: total,
      version: 2,
    })
  )
  if (limit != null) localStorage.setItem('oa_session_spend_limit', String(limit))
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <AnalyticsPage />
    </MemoryRouter>
  )

beforeEach(() => localStorage.clear())

describe('Analytics page spend limit warning', () => {
  it('warns next to the session cost when the limit is reached', () => {
    seed(4, 3)
    renderPage()
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent(
      'Over your spending limit: $4.00 spent of $3.00.'
    )
  })

  it('stays quiet under the limit and with no limit', () => {
    seed(1, 3)
    const { unmount } = renderPage()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    unmount()

    localStorage.clear()
    seed(100, null)
    renderPage()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
