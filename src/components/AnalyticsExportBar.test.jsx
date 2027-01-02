import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import AnalyticsExportBar from './AnalyticsExportBar'
import { expectNoA11yViolations } from '../test/a11y'

const stats = {
  totalRuns: 4,
  uniqueAgents: 2,
  favoriteProvider: 'openai',
  currentStreak: 2,
  longestStreak: 3,
  avgRunsPerDay: 2,
  mostProductiveDay: 'Tuesday',
  topAgents: [{ agentId: 'a1', agentName: 'Researcher', count: 4 }],
  providerDistribution: [{ name: 'openai', count: 4, pct: 100 }],
  categoryDistribution: [{ name: 'Research', count: 4, pct: 100 }],
  dailyRuns: [{ date: '2027-01-02', count: 4 }],
  recentRuns: [],
}

const originalShare = navigator.share
const originalClipboard = navigator.clipboard
const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL

afterEach(() => {
  Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true })
  Object.defineProperty(navigator, 'clipboard', { value: originalClipboard, configurable: true })
  if (originalCreateObjectURL) URL.createObjectURL = originalCreateObjectURL
  else delete URL.createObjectURL
  if (originalRevokeObjectURL) URL.revokeObjectURL = originalRevokeObjectURL
  else delete URL.revokeObjectURL
  vi.restoreAllMocks()
})

describe('AnalyticsExportBar', () => {
  it('renders JSON, CSV, and Copy Summary actions and passes axe checks', async () => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    const { container } = render(
      <AnalyticsExportBar stats={stats} timeRange="7d" timeRangeLabel="Last 7 Days" />
    )

    expect(screen.getByRole('button', { name: 'Export Dashboard Data' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy Summary' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()

    await expectNoA11yViolations(container)
  })

  it('exports CSV and reports download failure honestly', async () => {
    const createObjectURL = vi.fn(() => 'blob:csv')
    const revokeObjectURL = vi.fn()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    render(<AnalyticsExportBar stats={stats} timeRange="7d" timeRangeLabel="Last 7 Days" />)
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))

    expect(click).toHaveBeenCalledTimes(1)
    expect(click.mock.instances[0].download).toMatch(/^dashboard-export-.*\.csv$/)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:csv')
    expect(screen.getByRole('status')).toHaveTextContent('Dashboard CSV downloaded.')

    createObjectURL.mockImplementation(() => {
      throw new Error('blocked')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    expect(screen.getByRole('status')).toHaveTextContent('Could not export CSV.')
  })

  it('never shows Copied when clipboard copy and fallback both fail', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const originalExec = document.execCommand
    document.execCommand = vi.fn(() => false)
    try {
      render(<AnalyticsExportBar stats={stats} timeRange="all" timeRangeLabel="All Time" />)
      fireEvent.click(screen.getByRole('button', { name: 'Copy Summary' }))

      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent(
          'Copy failed. Your browser blocked clipboard access.'
        )
      )
      expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Copy Summary' })).toBeInTheDocument()
    } finally {
      document.execCommand = originalExec
    }
  })

  it('shows Copied after clipboard success and handles Share cancellation gracefully', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const abort = new Error('cancelled')
    abort.name = 'AbortError'
    const share = vi.fn().mockRejectedValueOnce(abort)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })

    render(<AnalyticsExportBar stats={stats} timeRange="30d" timeRangeLabel="Last 30 Days" />)

    fireEvent.click(screen.getByRole('button', { name: 'Copy Summary' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent('Summary copied to clipboard.')

    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('status')).not.toHaveTextContent('Could not share')
  })
})
