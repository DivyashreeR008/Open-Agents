import { describe, expect, it } from 'vitest'
import {
  AUTOMATION_RUN_HISTORY_LIMITS,
  AUTOMATION_RUN_TRUNCATION_SUFFIX,
  boundAutomationRuns,
  buildAutomationRunsArchive,
  isQuotaExceededError,
} from './automationHistoryRetention'

function makeRun(index, overrides = {}) {
  return {
    id: `run-${index}`,
    automationId: `auto-${index}`,
    status: 'success',
    startedAt: 1000 - index,
    output: `output-${index}`,
    error: null,
    ...overrides,
  }
}

describe('automationHistoryRetention', () => {
  it('keeps the newest 100 runs overall and marks older ones pruned', () => {
    const runs = Array.from({ length: 135 }, (_, index) => makeRun(index))
    const result = boundAutomationRuns(runs)

    expect(result.runs).toHaveLength(AUTOMATION_RUN_HISTORY_LIMITS.totalRuns)
    expect(result.runs[0].id).toBe('run-0')
    expect(result.runs.at(-1).id).toBe('run-99')
    expect(result.pruned).toBe(true)
    expect(result.truncated).toBe(false)
  })

  it('keeps up to 25 runs per automation without dropping newer runs of other automations', () => {
    const runs = [
      ...Array.from({ length: 30 }, (_, index) => makeRun(index, { automationId: 'automation-a' })),
      ...Array.from({ length: 5 }, (_, index) =>
        makeRun(30 + index, { automationId: 'automation-b' })
      ),
    ]
    const result = boundAutomationRuns(runs)

    expect(result.runs.filter((run) => run.automationId === 'automation-a')).toHaveLength(25)
    expect(result.runs.filter((run) => run.automationId === 'automation-b')).toHaveLength(5)
    expect(result.runs).toHaveLength(30)
    expect(result.runs[24].id).toBe('run-24')
    expect(result.runs[25].id).toBe('run-30')
    expect(result.pruned).toBe(true)
  })

  it('shortens long outputs and errors while leaving short values untouched', () => {
    const longOutput = 'x'.repeat(AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters + 100)
    const longError = 'y'.repeat(AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters + 50)
    const result = boundAutomationRuns([
      makeRun(0, { output: longOutput, error: longError }),
      makeRun(1, { automationId: 'short', output: 'short', error: 'small' }),
      makeRun(2, { automationId: 'nulls', output: null, error: null }),
    ])

    expect(result.truncated).toBe(true)
    expect(result.pruned).toBe(false)
    expect(result.runs[0].output).toHaveLength(
      AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters + AUTOMATION_RUN_TRUNCATION_SUFFIX.length
    )
    expect(result.runs[0].output.endsWith(AUTOMATION_RUN_TRUNCATION_SUFFIX)).toBe(true)
    expect(result.runs[0].error.endsWith(AUTOMATION_RUN_TRUNCATION_SUFFIX)).toBe(true)
    expect(result.runs[1].output).toBe('short')
    expect(result.runs[1].error).toBe('small')
    expect(result.runs[2].output).toBeNull()
    expect(result.runs[2].error).toBeNull()
  })

  it('drops malformed entries and handles non-arrays safely', () => {
    expect(boundAutomationRuns(null)).toEqual({ runs: [], pruned: false, truncated: false })
    const result = boundAutomationRuns([null, 'bad', [], makeRun(0), 42])
    expect(result.runs).toHaveLength(1)
    expect(result.runs[0].id).toBe('run-0')
    expect(result.pruned).toBe(true)
  })

  it('detects quota-related storage errors by name or legacy code', () => {
    expect(isQuotaExceededError({ name: 'QuotaExceededError' })).toBe(true)
    expect(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true)
    expect(isQuotaExceededError({ code: 22 })).toBe(true)
    expect(isQuotaExceededError({ code: 1014 })).toBe(true)
    expect(isQuotaExceededError(new Error('blocked'))).toBe(false)
    expect(isQuotaExceededError(null)).toBe(false)
  })

  it('builds an archive envelope with retention metadata and valid runs only', () => {
    const archive = buildAutomationRunsArchive({
      runs: [makeRun(0, { automationId: 'a1' }), null, 'bad', makeRun(1, { automationId: 'a1' })],
      automationId: 'a1',
      automationName: 'Daily digest',
      exportedAt: Date.UTC(2026, 0, 2),
    })

    expect(archive).toMatchObject({
      format: 'open-agents-automation-history',
      version: 1,
      automationId: 'a1',
      automationName: 'Daily digest',
      runCount: 2,
      retentionLimits: { ...AUTOMATION_RUN_HISTORY_LIMITS },
    })
    expect(archive.exportedAt).toBe('2026-01-02T00:00:00.000Z')
    expect(archive.runs.map((run) => run.id)).toEqual(['run-0', 'run-1'])
  })
})
