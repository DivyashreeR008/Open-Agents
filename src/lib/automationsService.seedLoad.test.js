// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { loadAutomations, loadRuns } from './automationsService'

const AUTOMATIONS_KEY = 'oa_automations_v2'
const RUNS_KEY = 'oa_automation_runs_v2'

describe('first load creates no records', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns empty lists and writes nothing to storage on a first visit', () => {
    expect(loadAutomations()).toEqual([])
    expect(loadRuns()).toEqual([])
    expect(localStorage.getItem(AUTOMATIONS_KEY)).toBeNull()
    expect(localStorage.getItem(RUNS_KEY)).toBeNull()
  })

  it('falls back to empty lists, not invented data, when stored JSON is corrupt', () => {
    localStorage.setItem(AUTOMATIONS_KEY, '{"broken":')
    localStorage.setItem(RUNS_KEY, 'not-json')

    expect(loadAutomations()).toEqual([])
    expect(loadRuns()).toEqual([])
  })

  it('returns stored records unchanged when they are valid', () => {
    const automations = [{ id: 'custom', name: 'Custom job' }]
    const runs = [{ id: 'custom-run', automationId: 'custom' }]
    localStorage.setItem(AUTOMATIONS_KEY, JSON.stringify(automations))
    localStorage.setItem(RUNS_KEY, JSON.stringify(runs))

    expect(loadAutomations()).toEqual(automations)
    expect(loadRuns()).toEqual(runs)
  })
})
