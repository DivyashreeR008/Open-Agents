import { describe, expect, it } from 'vitest'
import { countEstimatedRuns, describeEstimatedRuns } from './tokenUsageSource.js'

describe('countEstimatedRuns', () => {
  it('returns 0 for an empty list', () => {
    expect(countEstimatedRuns([])).toBe(0)
  })

  it('returns 0 for non-array input', () => {
    expect(countEstimatedRuns(undefined)).toBe(0)
    expect(countEstimatedRuns(null)).toBe(0)
    expect(countEstimatedRuns('runs')).toBe(0)
  })

  it('counts legacy runs with no usageSource as estimated', () => {
    expect(countEstimatedRuns([{ tokens: 10 }, { tokens: 0 }])).toBe(2)
  })

  it('does not count reported runs', () => {
    expect(countEstimatedRuns([{ usageSource: 'reported', tokens: 10 }])).toBe(0)
  })

  it('counts only estimated runs in a mixed list', () => {
    const runs = [
      { tokens: 0 },
      { usageSource: 'reported', tokens: 0 },
      { usageSource: 'estimated', tokens: 5 },
    ]
    expect(countEstimatedRuns(runs)).toBe(2)
  })

  it('does not infer provenance from token count', () => {
    const runs = [{ tokens: 0 }, { usageSource: 'reported', tokens: 0 }]
    expect(countEstimatedRuns(runs)).toBe(1)
  })
})

describe('describeEstimatedRuns', () => {
  it('returns null when no runs are estimated', () => {
    expect(describeEstimatedRuns([])).toBeNull()
    expect(describeEstimatedRuns([{ usageSource: 'reported', tokens: 0 }])).toBeNull()
  })

  it('describes all-estimated runs', () => {
    expect(describeEstimatedRuns([{ tokens: 1 }, { tokens: 2 }])).toBe(
      'Token counts are estimates (about 4 characters per token).'
    )
  })

  it('describes a mixed list with counts', () => {
    const runs = [{ tokens: 0 }, { usageSource: 'reported', tokens: 0 }]
    expect(describeEstimatedRuns(runs)).toContain('1 of 2')
  })

  it('returns null after flipping legacy run to reported', () => {
    const runs = [
      { usageSource: 'reported', tokens: 0 },
      { usageSource: 'reported', tokens: 0 },
    ]
    expect(describeEstimatedRuns(runs)).toBeNull()
  })
})
