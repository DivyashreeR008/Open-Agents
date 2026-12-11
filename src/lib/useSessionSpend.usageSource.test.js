import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useSessionSpend } from './useSessionSpend'
import { countEstimatedRuns, describeEstimatedRuns } from './tokenUsageSource'

// Reported and estimated token counts must stay distinguishable (#35).

beforeEach(() => {
  localStorage.clear()
})

describe('session spend usage source', () => {
  it('keeps the usage source of each run, also after a reload', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => {
      result.current.addRun({
        model: 'gpt-4o',
        inputTokens: 1000,
        outputTokens: 500,
        usageSource: 'reported',
      })
      result.current.addRun({
        model: 'gpt-4o',
        inputTokens: 10,
        outputTokens: 5,
        usageSource: 'estimated',
      })
    })
    expect(result.current.runs.map((run) => run.usageSource)).toEqual(['estimated', 'reported'])

    const reloaded = renderHook(() => useSessionSpend())
    expect(reloaded.result.current.runs.map((run) => run.usageSource)).toEqual([
      'estimated',
      'reported',
    ])
  })

  it('prices reported counts the same way as estimated ones', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => {
      result.current.addRun({
        model: 'gpt-4o',
        inputTokens: 1000,
        outputTokens: 500,
        usageSource: 'reported',
      })
      result.current.addRun({ model: 'gpt-4o', inputTokens: 1000, outputTokens: 500 })
    })
    const [legacy, reported] = result.current.runs
    expect(reported.totalCost).toBeGreaterThan(0)
    expect(reported.totalCost).toBe(legacy.totalCost)
  })

  it('counts runs without a reported source as estimated', () => {
    const runs = [{ usageSource: 'reported' }, { usageSource: 'estimated' }, {}]
    expect(countEstimatedRuns(runs)).toBe(2)
    expect(countEstimatedRuns(undefined)).toBe(0)
  })

  it('describes which counts are estimates', () => {
    expect(describeEstimatedRuns([])).toBeNull()
    expect(describeEstimatedRuns([{ usageSource: 'reported' }])).toBeNull()
    expect(describeEstimatedRuns([{}, { usageSource: 'estimated' }])).toBe(
      'Token counts are estimates (about 4 characters per token).'
    )
    expect(describeEstimatedRuns([{ usageSource: 'reported' }, {}])).toMatch(
      /^1 of 2 runs use estimated token counts/
    )
  })
})
