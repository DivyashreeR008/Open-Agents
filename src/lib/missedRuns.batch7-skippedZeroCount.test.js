import { describe, expect, it } from 'vitest'
import { AUTOMATION_MISSING_API_KEY_MESSAGE } from './apiKeyMessages'
import { describeUnexecutedRun } from './missedRuns'

describe('describeUnexecutedRun zero skipped count', () => {
  it('still describes a single skipped run and the missing key reason', () => {
    const copy = describeUnexecutedRun({
      status: 'skipped',
      skippedCount: 0,
      reason: 'no_key',
      startedAt: 0,
    })

    expect(copy.title).toBe('1 run skipped')
    expect(copy.detail).toContain(AUTOMATION_MISSING_API_KEY_MESSAGE)
  })
})
