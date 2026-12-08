// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addExampleAutomations,
  checkDueAutomations,
  isExampleAutomation,
  loadAutomations,
  loadRuns,
  removeExampleAutomations,
} from './automationsService'

const AUTOMATIONS_KEY = 'oa_automations_v2'
const RUNS_KEY = 'oa_automation_runs_v2'
const VAULT_KEY = 'oa_encrypted_vault_v2'
const SEED_IDS = ['auto_tech_seo_daily', 'auto_code_review_hourly']

function store(key, list) {
  localStorage.setItem(key, JSON.stringify(list))
}

describe('example automations', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('are added only on request, labelled, paused, keyless and without history', () => {
    const added = addExampleAutomations(1_000)

    expect(added.map((a) => a.id)).toEqual(SEED_IDS)
    for (const a of loadAutomations()) {
      expect(isExampleAutomation(a)).toBe(true)
      expect(a.enabled).toBe(false)
      expect(a.hasKey).toBe(false)
      expect(a.lastRunAt).toBeNull()
      expect(a.nextRunAt).toBeGreaterThan(1_000)
    }
    expect(loadRuns()).toEqual([])
  })

  it('are not added twice', () => {
    addExampleAutomations()
    expect(addExampleAutomations()).toEqual([])
    expect(loadAutomations()).toHaveLength(2)
  })

  it('keep the automations the user already has when added', () => {
    store(AUTOMATIONS_KEY, [{ id: 'auto_mine', name: 'Mine', enabled: true, hasKey: true }])
    addExampleAutomations()
    expect(loadAutomations().map((a) => a.id)).toEqual([...SEED_IDS, 'auto_mine'])
  })

  it('are removed in one action together with their runs, leaving the rest untouched', async () => {
    store(AUTOMATIONS_KEY, [{ id: 'auto_mine', name: 'Mine', enabled: true, hasKey: true }])
    addExampleAutomations()
    store(RUNS_KEY, [
      { id: 'run_1', automationId: SEED_IDS[0] },
      { id: 'run_2', automationId: 'auto_mine' },
    ])

    expect(await removeExampleAutomations()).toBe(2)

    expect(loadAutomations().map((a) => a.id)).toEqual(['auto_mine'])
    expect(loadRuns().map((r) => r.id)).toEqual(['run_2'])
    expect(await removeExampleAutomations()).toBe(0)
  })

  it('never run, and leave no failed run, when an unpaused example falls due', async () => {
    addExampleAutomations()
    store(
      AUTOMATIONS_KEY,
      loadAutomations().map((a) => ({ ...a, enabled: true, nextRunAt: Date.now() - 60_000 }))
    )
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const handled = await checkDueAutomations(Date.now())

    expect(handled.every((h) => h.ran.length === 0)).toBe(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(loadRuns().some((run) => run.status === 'failed' || run.status === 'error')).toBe(false)
  })
})

describe('installs that already hold the old seed data', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  const oldSeed = () =>
    SEED_IDS.map((id) => ({
      id,
      name: id,
      enabled: true,
      hasKey: true,
      lastRunAt: Date.now() - 1000,
    }))

  it('drops the two invented runs by id and keeps every other run', () => {
    store(RUNS_KEY, [
      { id: 'run_seed_1', automationId: SEED_IDS[0], status: 'success' },
      { id: 'run_seed_2', automationId: SEED_IDS[1], status: 'success' },
      { id: 'run_real', automationId: 'auto_mine', status: 'success' },
    ])

    expect(loadRuns().map((r) => r.id)).toEqual(['run_real'])
    expect(JSON.parse(localStorage.getItem(RUNS_KEY)).map((r) => r.id)).toEqual(['run_real'])
  })

  it('labels the old examples, clears the key flag and the invented last run', () => {
    store(AUTOMATIONS_KEY, oldSeed())

    const loaded = loadAutomations()

    for (const a of loaded) {
      expect(a.example).toBe(true)
      expect(a.hasKey).toBe(false)
      expect(a.lastRunAt).toBeNull()
    }
    expect(JSON.parse(localStorage.getItem(AUTOMATIONS_KEY))).toEqual(loaded)
  })

  it('keeps the key flag when the vault really holds a key for that example', () => {
    store(AUTOMATIONS_KEY, oldSeed())
    localStorage.setItem(VAULT_KEY, JSON.stringify({ [SEED_IDS[0]]: 'v2:cipher' }))

    const loaded = loadAutomations()

    expect(loaded.find((a) => a.id === SEED_IDS[0]).hasKey).toBe(true)
    expect(loaded.find((a) => a.id === SEED_IDS[1]).hasKey).toBe(false)
  })

  it('keeps the last-run time of an example that has a real run', () => {
    const list = oldSeed()
    store(AUTOMATIONS_KEY, list)
    store(RUNS_KEY, [{ id: 'run_real', automationId: SEED_IDS[0], status: 'success' }])

    const loaded = loadAutomations()

    expect(loaded.find((a) => a.id === SEED_IDS[0]).lastRunAt).toBe(list[0].lastRunAt)
    expect(loaded.find((a) => a.id === SEED_IDS[1]).lastRunAt).toBeNull()
  })

  it('leaves automations the user created alone', () => {
    const mine = { id: 'auto_user_1', name: 'mine', enabled: true, hasKey: true, lastRunAt: 5 }
    store(AUTOMATIONS_KEY, [mine])
    expect(loadAutomations()).toEqual([mine])
  })

  it('skips an old example that falls due instead of recording a failed run', async () => {
    store(
      AUTOMATIONS_KEY,
      oldSeed().map((a) => ({
        ...a,
        schedule: 'hourly',
        provider: 'openai',
        nextRunAt: Date.now() - 60_000,
      }))
    )
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const handled = await checkDueAutomations(Date.now())

    expect(handled.every((h) => h.ran.length === 0)).toBe(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(loadRuns().some((run) => run.status === 'failed' || run.status === 'error')).toBe(false)
  })
})
