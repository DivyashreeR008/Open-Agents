import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { readAgentActivity } from './agentActivity'
import { computeStats, recordAnalyticsRun } from './useAnalytics'
import { useSessionSpend } from './useSessionSpend'

// A run the user stopped keeps a 'stopped' status in every record (#4).

beforeEach(() => {
  localStorage.clear()
})

describe('stopped run records', () => {
  it('session spend keeps the status of each run, also after a reload', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => {
      result.current.addRun({
        model: 'gpt-4o',
        inputTokens: 10,
        outputTokens: 5,
        status: 'success',
      })
      result.current.addRun({
        model: 'gpt-4o',
        inputTokens: 10,
        outputTokens: 2,
        status: 'stopped',
      })
    })
    expect(result.current.runs.map((run) => run.status)).toEqual(['stopped', 'success'])

    const reloaded = renderHook(() => useSessionSpend())
    expect(reloaded.result.current.runs.map((run) => run.status)).toEqual(['stopped', 'success'])
  })

  it('session spend adds no status to runs recorded without one', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => {
      result.current.addRun({ model: 'gpt-4o', inputTokens: 10, outputTokens: 5 })
    })
    expect(result.current.runs[0]).not.toHaveProperty('status')
  })

  it('analytics stores the status and exposes it in recent runs', () => {
    recordAnalyticsRun({ runId: 'a_1', agentId: 'a', agentName: 'A', status: 'success' })
    recordAnalyticsRun({ runId: 'a_2', agentId: 'a', agentName: 'A', status: 'stopped' })
    recordAnalyticsRun({ runId: 'a_3', agentId: 'a', agentName: 'A' })

    const events = JSON.parse(localStorage.getItem('oa_analytics'))
    expect(events.map((event) => event.status)).toEqual([undefined, 'stopped', 'success'])

    const stats = computeStats(events)
    expect(stats.recentRuns.map((run) => run.status)).toEqual([undefined, 'stopped', 'success'])
  })

  it('agent activity shows a stopped manual run as stopped, not as a success', () => {
    localStorage.setItem(
      'OpenAgents_history',
      JSON.stringify([
        { id: 'r2', agentId: 'a', timestamp: 2, output: 'partial', status: 'stopped' },
        { id: 'r1', agentId: 'a', timestamp: 1, output: 'full', status: 'success' },
        { id: 'r0', agentId: 'a', timestamp: 0.5, output: 'legacy' },
      ])
    )
    const { runs } = readAgentActivity('a')
    expect(runs.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: 'r2', status: 'stopped' },
      { id: 'r1', status: 'success' },
      { id: 'r0', status: 'success' },
    ])
  })
})
