// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE,
  AUTOMATION_RUN_HISTORY_LIMITS,
  AUTOMATION_STORAGE_ERROR_EVENT,
  clearAllAutomationRuns,
  clearRunsForAutomation,
  deleteRun,
  downloadRunsArchive,
  loadRuns,
  saveRuns,
} from './automationsService'
import { AUTOMATION_RUN_TRUNCATION_SUFFIX } from './automationHistoryRetention'

const RUNS_KEY = 'oa_automation_runs_v2'

function makeRun(index, overrides = {}) {
  return {
    id: `run-${index}`,
    automationId: `auto-${index}`,
    status: 'success',
    startedAt: 10000 - index,
    output: `output-${index}`,
    error: null,
    ...overrides,
  }
}

function seedRuns(runs) {
  localStorage.setItem(RUNS_KEY, JSON.stringify(runs))
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('automation run history retention in the service', () => {
  it('bounds saved runs and stored records', () => {
    const runs = Array.from({ length: 130 }, (_, index) => makeRun(index))
    const result = saveRuns(runs)

    expect(result).toMatchObject({ ok: true, pruned: true, truncated: false })
    expect(JSON.parse(localStorage.getItem(RUNS_KEY))).toHaveLength(
      AUTOMATION_RUN_HISTORY_LIMITS.totalRuns
    )
    expect(loadRuns()).toHaveLength(AUTOMATION_RUN_HISTORY_LIMITS.totalRuns)
    expect(loadRuns()[0].id).toBe('run-0')
  })

  it('shortens long output and error text in the saved payload and returns truncated flag', () => {
    const longText = 'z'.repeat(AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters + 50)
    const result = saveRuns([makeRun(0, { output: longText, error: longText })])

    expect(result).toMatchObject({ ok: true, truncated: true })
    const stored = JSON.parse(localStorage.getItem(RUNS_KEY))[0]
    expect(stored.output.endsWith(AUTOMATION_RUN_TRUNCATION_SUFFIX)).toBe(true)
    expect(stored.error.endsWith(AUTOMATION_RUN_TRUNCATION_SUFFIX)).toBe(true)
  })

  it('trims an oversized existing store in memory and persists the bounded copy on load', () => {
    seedRuns(Array.from({ length: 140 }, (_, index) => makeRun(index)))

    const loaded = loadRuns()

    expect(loaded).toHaveLength(AUTOMATION_RUN_HISTORY_LIMITS.totalRuns)
    expect(JSON.parse(localStorage.getItem(RUNS_KEY))).toHaveLength(
      AUTOMATION_RUN_HISTORY_LIMITS.totalRuns
    )
  })

  it('reports quota failures instead of throwing and emits a storage error event', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const listener = vi.fn()
    window.addEventListener(AUTOMATION_STORAGE_ERROR_EVENT, listener)
    const error = new Error('quota exceeded')
    error.name = 'QuotaExceededError'
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw error
    })

    let result
    expect(() => {
      result = saveRuns([makeRun(0)])
    }).not.toThrow()

    expect(result).toMatchObject({
      ok: false,
      reason: 'quota',
      message: AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE,
      error,
    })
    expect(result.runs).toHaveLength(1)
    expect(warn).toHaveBeenCalledWith(
      'Automation run history was not saved: browser storage is full.'
    )
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener.mock.calls[0][0].detail).toMatchObject({
      reason: 'quota',
      message: AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE,
      key: RUNS_KEY,
    })

    window.removeEventListener(AUTOMATION_STORAGE_ERROR_EVENT, listener)
    setItem.mockRestore()
    warn.mockRestore()
  })

  it('reports unavailable storage distinctly from quota exhaustion', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked')
    })

    const result = saveRuns([makeRun(0)])

    expect(result).toMatchObject({ ok: false, reason: 'storage' })
    expect(result.message).toMatch(/browser storage is unavailable/i)
    setItem.mockRestore()
  })

  it('clears runs for one automation without touching others or schedules', () => {
    seedRuns([
      makeRun(0, { automationId: 'a1' }),
      makeRun(1, { automationId: 'a1' }),
      makeRun(2, { automationId: 'a2' }),
    ])

    const result = clearRunsForAutomation('a1')

    expect(result).toMatchObject({ ok: true, removed: 2 })
    expect(loadRuns().map((run) => run.id)).toEqual(['run-2'])
  })

  it('clears all automation runs and reports the removed count', () => {
    seedRuns([makeRun(0), makeRun(1), makeRun(2)])

    const result = clearAllAutomationRuns()

    expect(result).toMatchObject({ ok: true, removed: 3 })
    expect(loadRuns()).toEqual([])
  })

  it('returns deletion results and keeps deleting a missing run safe', () => {
    seedRuns([makeRun(0), makeRun(1)])

    expect(deleteRun('run-0')).toMatchObject({ ok: true })
    expect(deleteRun('missing')).toMatchObject({ ok: true })
    expect(loadRuns().map((run) => run.id)).toEqual(['run-1'])
  })

  it('reports an empty archive and builds a per-automation JSON download when runs exist', () => {
    seedRuns([])
    expect(downloadRunsArchive()).toMatchObject({ ok: false, reason: 'empty' })

    seedRuns([
      makeRun(0, { automationId: 'a1' }),
      makeRun(1, { automationId: 'a1' }),
      makeRun(2, { automationId: 'a2' }),
    ])
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:archive')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    try {
      const result = downloadRunsArchive({ automationId: 'a1', automationName: 'Daily Digest!' })

      expect(result).toMatchObject({ ok: true, count: 2 })
      expect(result.filename).toMatch(/^daily-digest-automation-history-\d{4}-\d{2}-\d{2}\.json$/)
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
      expect(click).toHaveBeenCalledTimes(1)
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:archive')
    } finally {
      click.mockRestore()
      if (originalCreate === undefined) delete URL.createObjectURL
      else URL.createObjectURL = originalCreate
      if (originalRevoke === undefined) delete URL.revokeObjectURL
      else URL.revokeObjectURL = originalRevoke
    }
  })
})
