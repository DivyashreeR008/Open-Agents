// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkDueAutomations, loadAutomations, loadRuns } from './automationsService'

const AUTOMATIONS_KEY = 'oa_automations_v2'
const VAULT_KEY = 'oa_encrypted_vault_v2'
const SEED_IDS = ['auto_tech_seo_daily', 'auto_code_review_hourly']

function storeAutomations(list) {
  localStorage.setItem(AUTOMATIONS_KEY, JSON.stringify(list))
}

describe('example automations never claim a key they do not have', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('seeds the examples without a key flag', () => {
    const seeded = loadAutomations()
    expect(seeded.map((a) => a.id)).toEqual(SEED_IDS)
    expect(seeded.every((a) => a.hasKey === false)).toBe(true)
  })

  it('clears the flag on installs that stored the old seed, and saves the correction', () => {
    storeAutomations(SEED_IDS.map((id) => ({ id, name: id, enabled: true, hasKey: true })))

    const loaded = loadAutomations()

    expect(loaded.every((a) => a.hasKey === false)).toBe(true)
    expect(JSON.parse(localStorage.getItem(AUTOMATIONS_KEY)).every((a) => a.hasKey === false)).toBe(
      true
    )
  })

  it('keeps the flag when a key really is in the vault for that example', () => {
    storeAutomations([
      { id: SEED_IDS[0], name: 'a', enabled: true, hasKey: true },
      { id: SEED_IDS[1], name: 'b', enabled: true, hasKey: true },
    ])
    localStorage.setItem(VAULT_KEY, JSON.stringify({ [SEED_IDS[0]]: 'v2:cipher' }))

    const loaded = loadAutomations()

    expect(loaded.find((a) => a.id === SEED_IDS[0]).hasKey).toBe(true)
    expect(loaded.find((a) => a.id === SEED_IDS[1]).hasKey).toBe(false)
  })

  it('leaves automations the user created alone, even without a vault entry', () => {
    storeAutomations([{ id: 'auto_user_1', name: 'mine', enabled: true, hasKey: true }])
    expect(loadAutomations()[0].hasKey).toBe(true)
  })

  it('does not run an old seeded example when it falls due: it is skipped, not failed', async () => {
    storeAutomations(
      SEED_IDS.map((id) => ({
        id,
        name: id,
        agentName: 'Agent',
        schedule: 'hourly',
        provider: 'openai',
        enabled: true,
        hasKey: true,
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
