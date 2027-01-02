import { beforeEach, describe, expect, it } from 'vitest'
import { readStoredList } from '../test/storageTestHelpers'
import { computeStats, recordAnalyticsRun } from './useAnalytics'

const NOW = new Date(2026, 4, 15, 12, 0, 0, 0)
const TODAY = NOW.getTime()
const VOTES_KEY = 'oa_analytics'

const at = (month, day, hour = 12, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute, 0, 0).getTime()

const dateKey = (value) => {
  const date = value instanceof Date ? value : new Date(value)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`
}

const event = (
  id,
  {
    agentId = 'agent-a',
    agentName = 'Agent A',
    provider = 'openai',
    category = 'Engineering',
    timestamp,
  } = {}
) => ({ id, agentId, agentName, provider, category, timestamp })

const activity = [
  event('today-1', { timestamp: at(5, 15, 9), agentId: 'agent-a' }),
  event('today-2', { timestamp: at(5, 15, 10), agentId: 'agent-a' }),
  event('today-3', {
    timestamp: at(5, 15, 11),
    agentId: 'agent-a',
    provider: 'anthropic',
    category: 'Research',
  }),
  event('today-4', {
    timestamp: at(5, 15, 12),
    agentId: 'agent-b',
    agentName: 'Agent B',
    category: 'Engineering',
  }),
  event('yesterday', {
    timestamp: at(5, 14),
    agentId: 'agent-b',
    agentName: 'Agent B',
    category: 'Research',
  }),
  event('two-days-ago', {
    timestamp: at(5, 13),
    agentId: 'agent-c',
    agentName: 'Agent C',
    provider: 'gemini',
    category: 'Engineering',
  }),
  event('last-sunday', {
    timestamp: at(5, 10),
    agentId: 'agent-a',
    category: 'Engineering',
  }),
  event('last-saturday', {
    timestamp: at(5, 9),
    agentId: 'agent-b',
    agentName: 'Agent B',
    provider: 'anthropic',
    category: 'Research',
  }),
]

beforeEach(() => {
  localStorage.clear()
})

describe('analytics totals and distributions', () => {
  it('derives counts, agents, providers, categories, and the most active day', () => {
    const stats = computeStats(activity, 'all', NOW)

    expect(stats.totalRuns).toBe(8)
    expect(stats.uniqueAgents).toBe(3)
    expect(stats.favoriteProvider).toBe('openai')
    expect(stats.topAgents).toEqual([
      { agentId: 'agent-a', agentName: 'Agent A', count: 4 },
      { agentId: 'agent-b', agentName: 'Agent B', count: 3 },
      { agentId: 'agent-c', agentName: 'Agent C', count: 1 },
    ])
    expect(
      stats.providerDistribution.map(({ name, count, pct }) => ({ name, count, pct }))
    ).toEqual([
      { name: 'openai', count: 5, pct: 63 },
      { name: 'anthropic', count: 2, pct: 25 },
      { name: 'gemini', count: 1, pct: 12 },
    ])
    expect(
      stats.categoryDistribution.map(({ name, count, pct }) => ({ name, count, pct }))
    ).toEqual([
      { name: 'Engineering', count: 5, pct: 63 },
      { name: 'Research', count: 3, pct: 37 },
    ])
    expect(stats.mostProductiveDay).toBe('Friday')
    expect(stats.avgRunsPerDay).toBe(1.6)
  })

  it('keeps the most recent ten events and preserves their stored order', () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      event(`recent-${index}`, { timestamp: TODAY - index * 1000 })
    )

    const stats = computeStats(many, 'all', NOW)

    expect(stats.totalRuns).toBe(12)
    expect(stats.recentRuns.map((run) => run.id)).toEqual(many.slice(0, 10).map((run) => run.id))
  })

  it('ignores non-record entries without mutating the supplied event list', () => {
    const supplied = [null, 42, 'event', ['nested'], activity[0]]
    const snapshot = [...supplied]

    const stats = computeStats(supplied, 'all', NOW)

    expect(stats.totalRuns).toBe(1)
    expect(stats.uniqueAgents).toBe(1)
    expect(supplied).toEqual(snapshot)
  })
})

describe('analytics rolling windows', () => {
  it('builds thirty daily buckets ending today and counts events per local day', () => {
    const stats = computeStats(activity, 'all', NOW)
    const counts = Object.fromEntries(stats.dailyRuns.map((day) => [day.date, day.count]))

    expect(stats.dailyRuns).toHaveLength(30)
    expect(stats.dailyRuns[0].date).toBe(dateKey(new Date(2026, 3, 16)))
    expect(stats.dailyRuns.at(-1)).toEqual({ date: '2026-05-15', count: 4 })
    expect(counts[dateKey(at(5, 14))]).toBe(1)
    expect(counts[dateKey(at(5, 13))]).toBe(1)
    expect(counts[dateKey(at(5, 12))]).toBe(0)
    expect(counts[dateKey(at(5, 10))]).toBe(1)
    expect(counts[dateKey(at(5, 9))]).toBe(1)
  })

  it('builds eighty-four heatmap buckets and marks the final local weekday', () => {
    const stats = computeStats(activity, 'all', NOW)

    expect(stats.heatmapData).toHaveLength(84)
    expect(stats.heatmapData.at(-1)).toEqual({
      date: '2026-05-15',
      dayOfWeek: 5,
      count: 4,
    })
  })

  it('filters each rolling range inclusively at its start boundary', () => {
    const boundary = at(5, 8, 12)
    const events = [
      event('now', { timestamp: at(5, 15, 12) }),
      event('yesterday', { timestamp: at(5, 14, 12) }),
      event('boundary', { timestamp: boundary }),
      event('just-before', { timestamp: boundary - 1 }),
      event('fifteen-days', { timestamp: at(4, 30, 12) }),
      event('old', { timestamp: new Date(2025, 0, 1).getTime() }),
    ]

    const sevenDays = computeStats(events, '7d', NOW)
    const thirtyDays = computeStats(events, '30d', NOW)
    const all = computeStats(events, 'all', NOW)

    expect(sevenDays.recentRuns.map((run) => run.id)).toEqual(['now', 'yesterday', 'boundary'])
    expect(thirtyDays.recentRuns.map((run) => run.id)).toEqual([
      'now',
      'yesterday',
      'boundary',
      'just-before',
      'fifteen-days',
    ])
    expect(all.totalRuns).toBe(6)
  })

  it('returns empty windows when the range contains no events', () => {
    const old = [event('old', { timestamp: new Date(2025, 0, 1).getTime() })]

    const stats = computeStats(old, '7d', NOW)

    expect(stats).toEqual({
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
      metadataCoverage: {
        provider: { known: 0, unknown: 0 },
        category: { known: 0, unknown: 0 },
      },
      provenance: { imported: 0, recorded: 0, unknown: 0 },
      spend: {
        totalCost: 0,
        reported: 0,
        estimated: 0,
        unattributed: 0,
        reportedComponents: 0,
        estimatedComponents: 0,
        unknownComponents: 0,
        totalTokens: 0,
        runsWithCost: 0,
        runsWithoutCost: 0,
        byAgent: [],
        byProvider: [],
        byModel: [],
      },
    })
  })
})

describe('analytics streaks', () => {
  it('counts the current streak through today and the longest run of active days', () => {
    const stats = computeStats(activity, 'all', NOW)

    expect(stats.currentStreak).toBe(3)
    expect(stats.longestStreak).toBe(3)
  })

  it('continues a current streak from yesterday when today has no events', () => {
    const events = [
      event('yesterday', { timestamp: at(5, 14) }),
      event('two-days-ago', { timestamp: at(5, 13) }),
    ]

    expect(computeStats(events, 'all', NOW).currentStreak).toBe(2)
  })

  it('reports no current streak when the last activity is older than yesterday', () => {
    const events = [
      event('older', { timestamp: at(5, 10) }),
      event('older-still', { timestamp: at(5, 9) }),
    ]

    const stats = computeStats(events, 'all', NOW)

    expect(stats.currentStreak).toBe(0)
    expect(stats.longestStreak).toBe(2)
  })

  it('does not merge separate active runs across a gap', () => {
    const events = [
      event('april-30', { timestamp: at(4, 30) }),
      event('may-1', { timestamp: at(5, 1) }),
      event('may-2', { timestamp: at(5, 2) }),
      event('may-10', { timestamp: at(5, 10) }),
    ]

    expect(computeStats(events, 'all', NOW).longestStreak).toBe(3)
  })

  it('handles an empty event list without inventing a streak', () => {
    const stats = computeStats([], 'all', NOW)

    expect(stats.currentStreak).toBe(0)
    expect(stats.longestStreak).toBe(0)
    expect(stats.avgRunsPerDay).toBe(0)
  })
})

describe('analytics event cap and stored records', () => {
  it('keeps five hundred events, drops the oldest, and derives totals from the cap', () => {
    const existing = Array.from({ length: 500 }, (_, index) =>
      event(`old-${index}`, { timestamp: TODAY - index * 1000 })
    )
    localStorage.setItem(VOTES_KEY, JSON.stringify(existing))

    recordAnalyticsRun({
      runId: 'newest',
      agentId: 'agent-new',
      agentName: 'New Agent',
      provider: 'openai',
      category: 'Engineering',
    })

    const stored = readStoredList(VOTES_KEY).sort((a, b) => b.timestamp - a.timestamp)
    expect(stored).toHaveLength(500)
    expect(stored[0].id).toBe('newest')
    expect(stored.at(-1).id).toBe('old-498')
    expect(computeStats(stored, 'all', NOW).totalRuns).toBe(500)
  })

  it('drops non-record entries from storage before appending a new event', () => {
    localStorage.setItem(
      VOTES_KEY,
      JSON.stringify([null, 'bad', event('kept', { timestamp: TODAY })])
    )

    recordAnalyticsRun({
      runId: 'new',
      agentId: 'agent-new',
      agentName: 'New Agent',
      provider: 'openai',
      category: 'Engineering',
    })

    expect(
      readStoredList(VOTES_KEY)
        .sort((a, b) => b.timestamp - a.timestamp)
        .map((item) => item.id)
    ).toEqual(['new', 'kept'])
  })
})

describe('analytics spending derivations', () => {
  it('aggregates spend across time ranges and groups by agent, provider, and model', () => {
    const spendEvents = [
      {
        ...event('r1', {
          agentId: 'a1',
          agentName: 'Researcher',
          provider: 'openai',
          timestamp: at(5, 14),
        }),
        model: 'gpt-4o',
        inputTokens: 1000,
        outputTokens: 500,
        inputCost: 0.1,
        outputCost: 0.2,
        totalCost: 0.3,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
        usageSource: 'reported',
      },
      {
        ...event('r2', {
          agentId: 'a2',
          agentName: 'Writer',
          provider: 'anthropic',
          timestamp: at(5, 1), // 14 days ago: in 30d/90d/all, outside 7d
        }),
        model: 'claude-3-5-sonnet-20241022',
        inputTokens: 2000,
        outputTokens: 1000,
        inputCost: 0.05,
        outputCost: 0.15,
        totalCost: 0.2,
        costProvenance: { version: 1, input: 'estimated', output: 'estimated' },
        usageSource: 'estimated',
      },
      {
        ...event('r3', {
          agentId: 'a1',
          agentName: 'Researcher',
          provider: 'openai',
          timestamp: at(3, 1), // 75 days ago: in 90d/all, outside 30d/7d
        }),
        model: 'gpt-4o',
        inputTokens: 500,
        outputTokens: 250,
        inputCost: 0,
        outputCost: 0,
        totalCost: 0,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
      {
        // Legacy event without cost or provenance: must stay unknown, never repriced
        ...event('r-legacy', {
          agentId: 'a3',
          agentName: 'Legacy',
          provider: 'gemini',
          timestamp: at(5, 13),
        }),
        model: 'gemini-2.5-flash',
      },
    ]

    const all = computeStats(spendEvents, 'all', NOW).spend
    expect(all.totalCost).toBeCloseTo(0.5, 10)
    expect(all.reported).toBeCloseTo(0.3, 10)
    expect(all.estimated).toBeCloseTo(0.2, 10)
    expect(all.unknownComponents).toBe(2)
    expect(all.totalTokens).toBe(5250)
    expect(all.runsWithCost).toBe(3) // genuine zero-cost r3 counts as known
    expect(all.runsWithoutCost).toBe(1)
    expect(all.byAgent.map((a) => a.agentId)).toEqual(['a1', 'a2', 'a3'])
    expect(all.byAgent[0].knownRuns).toBe(2)
    expect(all.byAgent[2].knownRuns).toBe(0)
    expect(all.byProvider.map((p) => p.name)).toEqual(['openai', 'anthropic', 'gemini'])
    expect(all.byModel.map((m) => m.model)).toEqual([
      'gpt-4o',
      'claude-3-5-sonnet-20241022',
      'gemini-2.5-flash',
    ])

    const seven = computeStats(spendEvents, '7d', NOW).spend
    expect(seven.totalCost).toBeCloseTo(0.3, 10)
    expect(seven.runsWithCost).toBe(1)
    expect(seven.runsWithoutCost).toBe(1)
    expect(seven.totalTokens).toBe(1500)

    const thirty = computeStats(spendEvents, '30d', NOW).spend
    expect(thirty.totalCost).toBeCloseTo(0.5, 10)
    expect(thirty.runsWithCost).toBe(2)
    expect(thirty.runsWithoutCost).toBe(1)

    const ninety = computeStats(spendEvents, '90d', NOW).spend
    expect(ninety.totalCost).toBeCloseTo(0.5, 10)
    expect(ninety.runsWithCost).toBe(3)
    expect(ninety.runsWithoutCost).toBe(1)
  })

  it('persists optional spend metadata in recordAnalyticsRun without breaking callers omitting it', () => {
    recordAnalyticsRun({
      runId: 'plain-run',
      agentId: 'a1',
      agentName: 'Plain',
    })
    recordAnalyticsRun({
      runId: 'spend-run',
      agentId: 'a2',
      agentName: 'Priced',
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 100,
      outputTokens: 50,
      inputCost: 0.01,
      outputCost: 0.02,
      totalCost: 0.03,
      costProvenance: { version: 1, input: 'estimated', output: 'estimated' },
      usageSource: 'reported',
    })

    const stored = readStoredList(VOTES_KEY)
    const plain = stored.find((item) => item.id === 'plain-run')
    const priced = stored.find((item) => item.id === 'spend-run')

    expect(plain).not.toHaveProperty('totalCost')
    expect(plain).not.toHaveProperty('costProvenance')
    expect(priced).toMatchObject({
      inputTokens: 100,
      outputTokens: 50,
      totalCost: 0.03,
      costProvenance: { version: 1, input: 'estimated', output: 'estimated' },
      usageSource: 'reported',
    })
  })

  it('rejects missing, null, negative, and non-finite cost values instead of coercing them to $0.00', () => {
    const events = [
      {
        ...event('missing-input', { timestamp: at(5, 14) }),
        outputCost: 0.2,
        totalCost: 0.2,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
      {
        ...event('missing-output', { timestamp: at(5, 14) }),
        inputCost: 0.1,
        totalCost: 0.1,
        costProvenance: { version: 1, input: 'estimated', output: 'estimated' },
      },
      {
        ...event('null-and-invalid', { timestamp: at(5, 14) }),
        inputCost: null,
        outputCost: 'not-a-number',
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
      {
        ...event('negative-and-infinite', { timestamp: at(5, 14) }),
        inputCost: -1,
        outputCost: Infinity,
        costProvenance: { version: 1, input: 'reported', output: 'estimated' },
      },
      {
        ...event('nan-input', { timestamp: at(5, 14) }),
        inputCost: NaN,
        outputCost: 0,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
      {
        ...event('genuine-zero', { timestamp: at(5, 14) }),
        inputCost: 0,
        outputCost: 0,
        totalCost: 0,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
    ]

    const { spend } = computeStats(events, 'all', NOW)
    expect(spend.reported).toBeCloseTo(0.2, 10)
    expect(spend.estimated).toBeCloseTo(0.1, 10)
    expect(spend.totalCost).toBeCloseTo(0.3, 10)
    // Valid components:
    // - missing-input: output (reported) = 1
    // - missing-output: input (estimated) = 1
    // - nan-input: output (reported, genuine 0) = 1
    // - genuine-zero: input + output (reported, genuine 0) = 2
    expect(spend.reportedComponents).toBe(4)
    expect(spend.estimatedComponents).toBe(1)
    // Unknown components:
    // - missing-input: input = 1
    // - missing-output: output = 1
    // - null-and-invalid: input + output = 2
    // - negative-and-infinite: input + output = 2
    // - nan-input: input = 1
    expect(spend.unknownComponents).toBe(7)
    // Runs with at least one valid known cost component:
    // missing-input, missing-output, nan-input, genuine-zero
    expect(spend.runsWithCost).toBe(4)
    // null-and-invalid, negative-and-infinite
    expect(spend.runsWithoutCost).toBe(2)
  })
})
