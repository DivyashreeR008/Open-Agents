import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildAnalyticsExportFilename,
  buildAnalyticsExportPayload,
  copyAnalyticsSummary,
  downloadAnalyticsFile,
  formatAnalyticsCsv,
  formatAnalyticsSummaryText,
  shareAnalyticsSummary,
} from './analyticsExport'

const fixedNow = new Date('2027-01-02T12:00:00.000Z')

const sampleStats = {
  totalRuns: 5,
  uniqueAgents: 2,
  favoriteProvider: 'openai',
  currentStreak: 2,
  longestStreak: 4,
  avgRunsPerDay: 1.5,
  mostProductiveDay: 'Monday',
  apiKey: 'sk-should-never-export',
  topAgents: [
    { agentId: 'a1', agentName: 'Researcher', count: 3, systemPrompt: 'SECRET_PROMPT' },
    { agentId: 'a2', agentName: '=HYPERLINK("https://evil.test","Click")', count: 2 },
  ],
  providerDistribution: [
    { name: 'openai', count: 3, pct: 60 },
    { name: 'anthropic', count: 2, pct: 40 },
  ],
  categoryDistribution: [{ name: '+SUM(A1:A2)', count: 5, pct: 100 }],
  metadataCoverage: {
    provider: { known: 5, unknown: 0 },
    category: { known: 5, unknown: 0 },
  },
  provenance: { imported: 1, recorded: 4, unknown: 0 },
  dailyRuns: [{ date: '2027-01-02', count: 5 }],
  recentRuns: [
    {
      id: 'a1_1',
      agentName: 'Researcher',
      provider: 'openai',
      category: '@cmd',
      model: '-model',
      duration: 1200,
      timestamp: 1700000000000,
      origin: 'recorded',
      inputs: { prompt: 'PRIVATE_PROMPT_SENTINEL' },
      output: 'PRIVATE_OUTPUT_SENTINEL',
    },
    {
      id: 'a2_2',
      agentName: '\tTabStart',
      provider: '\rCrStart',
      category: '\nLfStart',
      model: 'gpt-4o',
      duration: null,
      timestamp: 1700000001000,
      origin: 'history-import',
    },
  ],
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('analyticsExport', () => {
  it('builds sanitized filenames for JSON and CSV only', () => {
    expect(buildAnalyticsExportFilename('json', fixedNow)).toBe('dashboard-export-2027-01-02.json')
    expect(buildAnalyticsExportFilename('csv', fixedNow)).toBe('dashboard-export-2027-01-02.csv')
    expect(buildAnalyticsExportFilename('../../exe', fixedNow)).toBe(
      'dashboard-export-2027-01-02.json'
    )
  })

  it('builds an allowlisted JSON payload with time-range metadata and no sensitive fields', () => {
    const payload = buildAnalyticsExportPayload(sampleStats, {
      timeRange: '7d',
      timeRangeLabel: 'Last 7 Days',
      now: fixedNow,
    })
    const raw = JSON.stringify(payload)

    expect(payload.exportedAt).toBe('2027-01-02T12:00:00.000Z')
    expect(payload.timeRange).toBe('7d')
    expect(payload.timeRangeLabel).toBe('Last 7 Days')
    expect(payload.summary.totalRuns).toBe(5)
    expect(payload.topAgents).toHaveLength(2)
    expect(payload.providerDistribution).toHaveLength(2)
    expect(payload.dailyRuns).toEqual([{ date: '2027-01-02', count: 5 }])
    expect(raw).not.toContain('sk-should-never-export')
    expect(raw).not.toContain('SECRET_PROMPT')
    expect(raw).not.toContain('PRIVATE_PROMPT_SENTINEL')
    expect(raw).not.toContain('PRIVATE_OUTPUT_SENTINEL')
  })

  it('formats CSV with formula-injection protection across all dangerous prefixes', () => {
    const csv = formatAnalyticsCsv(sampleStats, {
      timeRange: '30d',
      timeRangeLabel: 'Last 30 Days',
      now: fixedNow,
    })

    expect(csv).toContain('Summary,Time Range,30d,Last 30 Days')
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.test"",""Click"")"')
    expect(csv).toContain("'+SUM(A1:A2)")
    expect(csv).toContain("'@cmd")
    expect(csv).toContain("'-model")
    expect(csv).toContain("'\tTabStart")
    expect(csv).toContain('"\'\rCrStart"')
    expect(csv).toContain('"\'\nLfStart"')
    expect(csv).not.toContain('sk-should-never-export')
    expect(csv).not.toContain('PRIVATE_OUTPUT_SENTINEL')
  })

  it('formats a readable plain-text summary without sensitive fields', () => {
    const text = formatAnalyticsSummaryText(sampleStats, { timeRangeLabel: 'Last 7 Days' })
    expect(text).toContain('Open-Agents Dashboard Summary (Last 7 Days)')
    expect(text).toContain('- Total runs: 5')
    expect(text).toContain('- Unique agents: 2')
    expect(text).toContain('- Favorite provider: openai')
    expect(text).toContain('Researcher (3)')
    expect(text).not.toContain('sk-should-never-export')
    expect(text).not.toContain('PRIVATE_PROMPT_SENTINEL')
  })

  it('handles download success and failure while revoking object URLs and cleaning DOM', () => {
    const createObjectURL = vi.fn(() => 'blob:ok')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    expect(downloadAnalyticsFile('{}', 'application/json', 'dashboard-export.json')).toEqual({
      ok: true,
    })
    expect(click).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:ok')
    expect(document.body.querySelectorAll('a')).toHaveLength(0)

    createObjectURL.mockImplementation(() => {
      throw new Error('disk full')
    })
    const failed = downloadAnalyticsFile('{}', 'application/json', 'dashboard-export.json')
    expect(failed.ok).toBe(false)
    expect(document.body.querySelectorAll('a')).toHaveLength(0)
  })

  it('copies via Clipboard API, falls back to execCommand, and reports failure accurately', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    expect(await copyAnalyticsSummary('hello')).toEqual({ ok: true, method: 'clipboard' })
    expect(writeText).toHaveBeenCalledWith('hello')

    // Fallback succeeds
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const originalExec = document.execCommand
    document.execCommand = vi.fn(() => true)
    try {
      expect(await copyAnalyticsSummary('fallback')).toEqual({ ok: true, method: 'fallback' })
      expect(document.body.querySelectorAll('textarea')).toHaveLength(0)

      // Fallback returns false -> must report failure, not success
      document.execCommand = vi.fn(() => false)
      expect(await copyAnalyticsSummary('denied')).toEqual({ ok: false })
      expect(document.body.querySelectorAll('textarea')).toHaveLength(0)
    } finally {
      document.execCommand = originalExec
    }
  })

  it('handles native Web Share API availability, success, cancellation, and error', async () => {
    const originalShare = navigator.share
    try {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
      expect(await shareAnalyticsSummary({ text: 'summary' })).toEqual({
        ok: false,
        unsupported: true,
      })

      const share = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'share', { value: share, configurable: true })
      expect(await shareAnalyticsSummary({ title: 'Title', text: 'Body' })).toEqual({ ok: true })
      expect(share).toHaveBeenCalledWith({ title: 'Title', text: 'Body' })

      const abort = new Error('cancelled')
      abort.name = 'AbortError'
      share.mockRejectedValueOnce(abort)
      expect(await shareAnalyticsSummary({ text: 'Body' })).toEqual({
        ok: false,
        cancelled: true,
      })

      share.mockRejectedValueOnce(new Error('share failed'))
      const failed = await shareAnalyticsSummary({ text: 'Body' })
      expect(failed.ok).toBe(false)
      expect(failed.cancelled).toBe(false)
    } finally {
      Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true })
    }
  })
})
