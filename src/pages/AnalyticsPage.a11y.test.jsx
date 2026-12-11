import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { expectNoA11yViolations } from '../test/a11y'

const state = vi.hoisted(() => ({
  stats: null,
  byRange: {},
  spendRuns: [],
  totalSpend: 0,
}))

vi.mock('../lib/useAnalytics', () => ({
  useAnalytics: (range) => ({
    stats: state.byRange[range] ?? state.stats,
    clearAnalytics: vi.fn(),
  }),
}))
vi.mock('../lib/useSessionSpend', () => ({
  useSessionSpend: () => ({ runs: state.spendRuns, totalSpend: state.totalSpend }),
}))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import AnalyticsPage from './AnalyticsPage'

const emptyStats = {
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
}

const populatedStats = {
  totalRuns: 15,
  uniqueAgents: 3,
  favoriteProvider: 'openai',
  currentStreak: 1,
  longestStreak: 5,
  avgRunsPerDay: 2.5,
  mostProductiveDay: 'Wednesday',
  topAgents: [
    { agentId: 'a1', agentName: 'Researcher', count: 10 },
    { agentId: 'a2', agentName: 'Writer', count: 5 },
  ],
  providerDistribution: [
    { name: 'openai', count: 10, pct: 67 },
    { name: 'anthropic', count: 5, pct: 33 },
  ],
  categoryDistribution: [
    { name: 'Research', count: 9, pct: 60 },
    { name: 'Writing', count: 6, pct: 40 },
  ],
  dailyRuns: [
    { date: '2026-10-01', count: 1 },
    { date: '2026-10-02', count: 4 },
    { date: '2026-10-03', count: 0 },
    { date: '2026-10-04', count: 2 },
  ],
  heatmapData: [
    { date: '2026-10-01', dayOfWeek: 4, count: 1 },
    { date: '2026-10-02', dayOfWeek: 5, count: 4 },
    { date: '2026-10-03', dayOfWeek: 6, count: 0 },
    { date: '2026-10-04', dayOfWeek: 0, count: 2 },
  ],
  recentRuns: [
    {
      id: 'a1_run1',
      agentName: 'Researcher',
      category: 'Research',
      provider: 'openai',
      model: 'gpt-4o',
      duration: 1800,
      timestamp: Date.UTC(2026, 9, 4, 10, 30),
    },
    {
      agentName: 'Legacy Entry',
      provider: 'anthropic',
      timestamp: Date.UTC(2026, 9, 3, 9, 0),
    },
  ],
}

function AgentMarker() {
  const { id } = useParams()
  return <div>Agent page {id}</div>
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/analytics']}>
      <Routes>
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/agents" element={<div>Agent library</div>} />
        <Route path="/agent/:id" element={<AgentMarker />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  state.stats = emptyStats
  state.byRange = {}
  state.spendRuns = []
  state.totalSpend = 0
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('AnalyticsPage accessibility and text equivalents', () => {
  it('passes axe checks in the empty state', async () => {
    const { container } = renderPage()

    expect(screen.getByRole('heading', { name: 'No analytics yet' })).toBeInTheDocument()
    const runBtn = screen.getByRole('button', { name: /Run an Agent/ })
    expect(runBtn).toHaveAttribute('type', 'button')
    runBtn.querySelectorAll('svg').forEach((svg) => {
      expect(svg).toHaveAttribute('aria-hidden', 'true')
    })

    await expectNoA11yViolations(container)
  })

  it('passes axe checks in the filtered-empty state and mentions the selected time range', async () => {
    state.stats = populatedStats
    state.byRange = { '7d': emptyStats }
    const { container } = renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Last 7 Days' }))

    expect(screen.getByRole('heading', { name: 'No data in this range' })).toBeInTheDocument()
    expect(screen.getByText(/selected time range \(Last 7 Days\)/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Show All Time/ })).toHaveAttribute('type', 'button')

    await expectNoA11yViolations(container)
  })

  it('passes axe checks in the populated state with session spend', async () => {
    state.stats = populatedStats
    state.spendRuns = [
      { model: 'gpt-4o', inputTokens: 1200, outputTokens: 300, totalCost: 0.006, timestamp: 2 },
    ]
    state.totalSpend = 0.006

    const { container } = renderPage()
    await expectNoA11yViolations(container)
  })

  it('provides non-duplicated stat tile text equivalents with units, fallbacks, and active time range', () => {
    state.stats = {
      ...populatedStats,
      favoriteProvider: null,
      mostProductiveDay: null,
    }
    state.byRange = {
      '7d': {
        ...populatedStats,
        totalRuns: 3,
        uniqueAgents: 1,
      },
    }

    renderPage()

    const primary = screen.getByRole('region', { name: 'Primary metrics (All Time)' })
    expect(within(primary).getByText('Total Runs (All Time): 15 runs')).toBeInTheDocument()
    expect(within(primary).getByText('Unique Agents (All Time): 3 agents')).toBeInTheDocument()
    expect(within(primary).getByText('Favorite Provider (All Time): None')).toBeInTheDocument()
    expect(within(primary).getByText('Current Day Streak (All Time): 1 day')).toBeInTheDocument()

    const insights = screen.getByRole('region', { name: 'Activity insights (All Time)' })
    expect(within(insights).getByText('Best Streak (All Time): 5 days')).toBeInTheDocument()
    expect(
      within(insights).getByText('Average runs per active day (All Time): 2.5 runs')
    ).toBeInTheDocument()
    expect(within(insights).getByText('Peak Day (All Time): None')).toBeInTheDocument()
    expect(within(insights).getByText('Categories (All Time): 2 categories')).toBeInTheDocument()

    // Visual duplicates inside stat cards are hidden from screen readers
    expect(within(primary).getByText('Total Runs')).toHaveAttribute('aria-hidden', 'true')
    expect(within(insights).getByText('Avg/Day')).toHaveAttribute('aria-hidden', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Last 7 Days' }))
    expect(
      screen.getByRole('region', { name: 'Primary metrics (Last 7 Days)' })
    ).toBeInTheDocument()
    expect(screen.getByText('Total Runs (Last 7 Days): 3 runs')).toBeInTheDocument()
  })

  it('exposes accessible text equivalents for heatmap, provider donut, and sparkline without adding extra img roles', () => {
    state.stats = populatedStats
    state.byRange = {
      '7d': {
        ...populatedStats,
        totalRuns: 6,
      },
    }
    renderPage()

    // Heatmap day cells keep role="img" exclusively
    expect(screen.getAllByRole('img')).toHaveLength(populatedStats.heatmapData.length)
    expect(
      screen.getByText(
        'Activity over the last 12 weeks (2026-10-01 to 2026-10-04); selected filter: All Time. 7 runs across 3 active days. Peak day: 2026-10-02 with 4 runs.'
      )
    ).toBeInTheDocument()

    // Provider donut SVG and visual legend are hidden from AT; single figcaption carries counts & pcts
    const providersSection = screen.getByRole('region', { name: 'Providers' })
    expect(providersSection.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(
      within(providersSection).getByText(
        'Provider breakdown for All Time, 15 runs total: OpenAI: 10 runs (67%); Anthropic: 5 runs (33%).'
      )
    ).toBeInTheDocument()

    // Sparkline SVG and visual axis markers are hidden from AT; figcaption summarizes trend
    const sparklineSection = screen.getByRole('region', { name: 'Last 30 Days' })
    expect(sparklineSection.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(
      within(sparklineSection).getByText(
        'Daily runs over the last 30 days (2026-10-01 to 2026-10-04); selected filter: All Time. 7 runs across 3 active days. Peak: 4 runs on 2026-10-02. Start (2026-10-01): 1 run. Latest (2026-10-04): 2 runs.'
      )
    ).toBeInTheDocument()

    // Switching to Last 7 Days preserves the fixed 12-week / 30-day window wording while updating selected filter
    fireEvent.click(screen.getByRole('button', { name: 'Last 7 Days' }))
    expect(
      screen.getByText(/Activity over the last 12 weeks .* selected filter: Last 7 Days\./)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Daily runs over the last 30 days .* selected filter: Last 7 Days\./)
    ).toBeInTheDocument()
  })

  it('makes top agents and recent timeline keyboard-accessible and labels scrollable regions', async () => {
    const user = userEvent.setup()
    state.stats = populatedStats
    state.spendRuns = [
      { model: 'gpt-4o', inputTokens: 1000, outputTokens: 500, totalCost: 0.004, timestamp: 1 },
    ]
    state.totalSpend = 0.004

    renderPage()

    // Top Agents uses buttons inside a list
    const topAgentsSection = screen.getByRole('region', { name: 'Top Agents' })
    expect(
      within(topAgentsSection).getByText(
        'Top 2 agents for All Time out of 15 total runs. Leading agent: Researcher with 10 runs.'
      )
    ).toBeInTheDocument()
    const writerBtn = within(topAgentsSection).getByRole('button', { name: /Writer/ })
    expect(writerBtn).toHaveAttribute('type', 'button')

    // Scrollable Categories region is keyboard focusable
    const categoriesRegion = screen.getByRole('region', {
      name: 'Category breakdown for All Time, scrollable',
    })
    expect(categoriesRegion).toHaveAttribute('tabindex', '0')
    categoriesRegion.focus()
    expect(categoriesRegion).toHaveFocus()

    // Scrollable Session Runs region is keyboard focusable and exposes full token wording
    const sessionRegion = screen.getByRole('region', {
      name: 'Recent session runs, scrollable',
    })
    expect(sessionRegion).toHaveAttribute('tabindex', '0')
    expect(
      within(sessionRegion).getByText(
        'gpt-4o: 1,000 input tokens, 500 output tokens (estimated), estimated cost $0.004'
      )
    ).toBeInTheDocument()

    // Recent Activity has button for navigable run and non-button for run without id
    const recentSection = screen.getByRole('region', { name: 'Recent Activity' })
    const navigableRun = within(recentSection).getByRole('button', { name: /Researcher/ })
    expect(within(recentSection).queryByRole('button', { name: /Legacy Entry/ })).toBeNull()

    navigableRun.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Agent page a1')).toBeInTheDocument()
  })
})
