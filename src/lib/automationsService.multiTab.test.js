// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const keyStoreState = vi.hoisted(() => ({ key: null }))
const provider = vi.hoisted(() => ({ runAgent: vi.fn() }))

vi.mock('./automationKeyStore', () => ({
  CredentialProtectionError: class extends Error {},
  getOrCreateDeviceKey: async () => keyStoreState.key,
}))
vi.mock('./llmAdapter', () => ({ runAgent: provider.runAgent }))
vi.mock('./useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: {}, isSupabaseConfigured: false }))

const NOW = Date.UTC(2026, 10, 3, 12, 0, 0)
const SCHEDULER_LEASE_KEY = 'oa_automation_scheduler_lease_v1'

// Each tab loads its own copy of the module (its own in-memory state), while all tabs share
// localStorage, the device key and the provider, as two windows of the app do.
async function openTab() {
  vi.resetModules()
  return import('./automationsService')
}

async function makeAutomation(tab, name) {
  const created = await tab.createAutomation({
    name,
    agentId: 'a1',
    agentName: 'Agent One',
    schedule: 'daily',
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'sk-test-key',
    emailNotification: false,
  })
  const patched = { ...created, nextRunAt: NOW - 30_000, enabled: true }
  tab.saveAutomations([...tab.loadAutomations().filter((a) => a.id !== created.id), patched])
  return patched
}

const succeeded = (tab, id) =>
  tab.getRunsForAutomation(id).filter((run) => run.status === 'success')

// The first provider call stays open until release() is called; later calls answer at once.
function holdFirstRun() {
  let release
  provider.runAgent.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ content: 'slow', tokens: 1, duration: 1 })
      })
  )
  return () => release()
}

// The same lock manager instance is handed to every tab, the way the browser shares
// navigator.locks between windows of one origin.
function installWebLocks() {
  const held = new Set()
  const requests = []
  const locks = {
    requests,
    async request(name, options, callback) {
      requests.push({ name, options })
      if (held.has(name)) return callback(null)
      held.add(name)
      try {
        return await callback({ name, mode: 'exclusive' })
      } finally {
        held.delete(name)
      }
    },
  }
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true })
  return locks
}

function removeWebLocks() {
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true })
}

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})

beforeEach(async () => {
  localStorage.clear()
  keyStoreState.key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
  provider.runAgent.mockReset()
  provider.runAgent.mockResolvedValue({ content: 'done', tokens: 12, duration: 5 })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.setItem('oa_automations_v2', '[]')
  localStorage.setItem('oa_automation_runs_v2', '[]')
})

afterEach(() => {
  delete navigator.locks
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each([
  ['with the Web Locks API', installWebLocks],
  ['with the localStorage lease fallback', removeWebLocks],
])('two open tabs %s', (_label, setUpLocks) => {
  beforeEach(() => {
    setUpLocks()
  })

  it('runs a due automation once when the second tab ticks while the first is mid-run', async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    const first = await makeAutomation(tabA, 'First')
    const second = await makeAutomation(tabA, 'Second')
    const release = holdFirstRun()

    const tickA = tabA.checkDueAutomations(NOW)
    await vi.waitFor(() => expect(provider.runAgent).toHaveBeenCalledTimes(1))

    // Tab B ticks while tab A is still waiting on the first automation.
    await tabB.checkDueAutomations(NOW + 1_000)
    release()
    await tickA

    expect(provider.runAgent).toHaveBeenCalledTimes(2)
    expect(succeeded(tabA, first.id)).toHaveLength(1)
    expect(succeeded(tabA, second.id)).toHaveLength(1)
    expect(tabA.loadRuns()).toHaveLength(2)
  })

  it('does not run an automation that another tab disabled while an earlier run was going', async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    const first = await makeAutomation(tabA, 'First')
    const second = await makeAutomation(tabA, 'Second')
    const release = holdFirstRun()

    const tickA = tabA.checkDueAutomations(NOW)
    await vi.waitFor(() => expect(provider.runAgent).toHaveBeenCalledTimes(1))

    await tabB.toggleAutomation(second.id)
    expect(tabB.getAutomation(second.id).enabled).toBe(false)
    release()
    await tickA

    expect(provider.runAgent).toHaveBeenCalledTimes(1)
    expect(succeeded(tabA, first.id)).toHaveLength(1)
    expect(tabA.getRunsForAutomation(second.id)).toHaveLength(0)
  })

  it('lets the other tab take over once the first tab has finished', async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    const automation = await makeAutomation(tabA, 'Daily')

    await tabA.checkDueAutomations(NOW)
    expect(succeeded(tabA, automation.id)).toHaveLength(1)

    // The next window is a day later; tab A is gone by then and tab B runs it.
    const nextRunAt = tabB.getAutomation(automation.id).nextRunAt
    vi.setSystemTime(nextRunAt + 1_000)
    const handled = await tabB.checkDueAutomations(nextRunAt + 1_000)

    expect(handled).toHaveLength(1)
    expect(succeeded(tabB, automation.id)).toHaveLength(2)
    expect(provider.runAgent).toHaveBeenCalledTimes(2)
  })
})

describe('the Web Locks API', () => {
  it('holds one named lock for the whole check and skips the tick when it is taken', async () => {
    const locks = installWebLocks()
    const tabA = await openTab()
    const tabB = await openTab()
    const automation = await makeAutomation(tabA, 'Daily')
    const release = holdFirstRun()

    const tickA = tabA.checkDueAutomations(NOW)
    await vi.waitFor(() => expect(provider.runAgent).toHaveBeenCalledTimes(1))
    const nextRunAt = tabA.getAutomation(automation.id).nextRunAt

    expect(await tabB.checkDueAutomations(NOW + 1_000)).toEqual([])
    expect(locks.requests).toEqual([
      { name: tabA.SCHEDULER_LOCK_NAME, options: { ifAvailable: true } },
      { name: tabA.SCHEDULER_LOCK_NAME, options: { ifAvailable: true } },
    ])
    expect(tabB.getAutomation(automation.id).nextRunAt).toBe(nextRunAt)

    release()
    await tickA
    expect(localStorage.getItem(SCHEDULER_LEASE_KEY)).toBeNull()
  })

  it('falls back to the lease when the browser refuses the lock request', async () => {
    Object.defineProperty(navigator, 'locks', {
      value: { request: () => Promise.reject(new DOMException('opaque origin', 'SecurityError')) },
      configurable: true,
    })
    const tab = await openTab()
    const automation = await makeAutomation(tab, 'Daily')

    const handled = await tab.checkDueAutomations(NOW)

    expect(handled).toHaveLength(1)
    expect(succeeded(tab, automation.id)).toHaveLength(1)
    expect(localStorage.getItem(SCHEDULER_LEASE_KEY)).toBeNull()
  })
})

describe('the localStorage lease fallback', () => {
  beforeEach(() => {
    removeWebLocks()
  })

  it('skips the tick while another tab holds a live lease and leaves the schedule alone', async () => {
    const tab = await openTab()
    const automation = await makeAutomation(tab, 'Daily')
    localStorage.setItem(
      SCHEDULER_LEASE_KEY,
      JSON.stringify({ owner: 'tab_other', expiresAt: NOW + 60_000 })
    )

    expect(await tab.checkDueAutomations(NOW)).toEqual([])

    expect(provider.runAgent).not.toHaveBeenCalled()
    expect(tab.getAutomation(automation.id).nextRunAt).toBe(NOW - 30_000)
    expect(JSON.parse(localStorage.getItem(SCHEDULER_LEASE_KEY)).owner).toBe('tab_other')
  })

  it('takes over an expired lease left by a tab that closed mid-check', async () => {
    const tab = await openTab()
    const automation = await makeAutomation(tab, 'Daily')
    localStorage.setItem(
      SCHEDULER_LEASE_KEY,
      JSON.stringify({ owner: 'tab_closed', expiresAt: NOW - 1 })
    )

    const handled = await tab.checkDueAutomations(NOW)

    expect(handled).toHaveLength(1)
    expect(succeeded(tab, automation.id)).toHaveLength(1)
    expect(localStorage.getItem(SCHEDULER_LEASE_KEY)).toBeNull()
  })

  it('renews its lease while a long run is in flight', async () => {
    const renewals = []
    vi.spyOn(globalThis, 'setInterval').mockImplementation((fn, ms) => {
      renewals.push({ fn, ms })
      return renewals.length
    })
    vi.spyOn(globalThis, 'clearInterval').mockImplementation(() => {})
    const tab = await openTab()
    await makeAutomation(tab, 'Daily')
    const release = holdFirstRun()

    const tick = tab.checkDueAutomations(NOW)
    // vi.waitFor polls with setInterval, which is mocked here.
    for (let i = 0; i < 50 && provider.runAgent.mock.calls.length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
    const leaseTimer = renewals.find(({ ms }) => ms === tab.SCHEDULER_LEASE_RENEW_INTERVAL_MS)
    expect(leaseTimer).toBeDefined()
    expect(JSON.parse(localStorage.getItem(SCHEDULER_LEASE_KEY)).expiresAt).toBe(
      NOW + tab.SCHEDULER_LEASE_TTL_MS
    )

    vi.setSystemTime(NOW + 90_000)
    leaseTimer.fn()
    expect(JSON.parse(localStorage.getItem(SCHEDULER_LEASE_KEY)).expiresAt).toBe(
      NOW + 90_000 + tab.SCHEDULER_LEASE_TTL_MS
    )

    release()
    await tick
    expect(localStorage.getItem(SCHEDULER_LEASE_KEY)).toBeNull()
  })
})

describe('one tab', () => {
  it('does not start a second check while its own earlier check is still running', async () => {
    removeWebLocks()
    const tab = await openTab()
    await makeAutomation(tab, 'Daily')
    const release = holdFirstRun()

    const first = tab.checkDueAutomations(NOW)
    await vi.waitFor(() => expect(provider.runAgent).toHaveBeenCalledTimes(1))
    expect(await tab.checkDueAutomations(NOW + 60_000)).toEqual([])

    release()
    expect(await first).toHaveLength(1)
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
  })
})
