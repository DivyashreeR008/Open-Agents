// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readStoredMap } from '../test/storageTestHelpers'

const keyStoreState = vi.hoisted(() => ({ key: null }))
const provider = vi.hoisted(() => ({ runAgent: vi.fn() }))

vi.mock('./automationKeyStore', () => ({
  CredentialProtectionError: class extends Error {},
  getOrCreateDeviceKey: async () => keyStoreState.key,
}))
vi.mock('./llmAdapter', () => ({ runAgent: provider.runAgent }))
vi.mock('./useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: {}, isSupabaseConfigured: false }))

import {
  RUN_LOCK_HEARTBEAT_INTERVAL_MS,
  RUN_LOCK_HEARTBEAT_TIMEOUT_MS,
  acquireRunLock,
  checkDueAutomations,
  createAutomation,
  getAutomation,
  getRunLock,
  getRunsForAutomation,
  isRunLockStale,
  loadAutomations,
  loadRuns,
  releaseStaleRunLocks,
  runAutomationNow,
  saveAutomations,
  saveRuns,
} from './automationsService'

const HOUR = 60 * 60 * 1000
const NOW = Date.UTC(2026, 10, 3, 12, 0, 0)
const RUN_LOCKS_KEY = 'oa_automation_run_locks_v2'

async function makeAutomation(overrides = {}) {
  const created = await createAutomation({
    name: 'Daily check',
    agentId: 'a1',
    agentName: 'Agent One',
    schedule: 'daily',
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'sk-test-key',
    emailNotification: false,
  })
  const { missedPolicy, hasKey, nextRunAt } = overrides
  const patched = {
    ...created,
    ...(missedPolicy !== undefined ? { missedPolicy } : {}),
    ...(hasKey !== undefined ? { hasKey } : {}),
    nextRunAt: nextRunAt ?? NOW - 30_000,
    enabled: overrides.enabled ?? true,
  }
  saveAutomations([patched, ...loadAutomations().filter((a) => a.id !== created.id)])
  return patched
}

// A lock as another tab (or this tab before a reload) would have left it.
function seedLock(
  automationId,
  { runId = 'run_other_tab', startedAt = NOW, heartbeatAt = NOW } = {}
) {
  const locks = readStoredMap(RUN_LOCKS_KEY)
  locks[automationId] = { runId, startedAt, heartbeatAt }
  localStorage.setItem(RUN_LOCKS_KEY, JSON.stringify(locks))
  return runId
}

function seedRunningRecord(automation, runId, startedAt = NOW) {
  const record = {
    id: runId,
    agentId: automation.agentId,
    trigger: 'scheduled',
    automationId: automation.id,
    automationName: automation.name,
    agentName: automation.agentName,
    status: 'running',
    startedAt,
    completedAt: null,
    duration: 0,
    tokens: 0,
    output: '',
    error: null,
    emailSent: false,
  }
  saveRuns([record, ...loadRuns()])
  return record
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
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('single-flight run locks', () => {
  it('concurrent manual triggers run exactly once', async () => {
    let release
    provider.runAgent.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ content: 'late', tokens: 1, duration: 1 })
        })
    )
    const a = await makeAutomation({ nextRunAt: NOW + HOUR })

    const first = runAutomationNow(a.id)
    await vi.waitFor(() => expect(provider.runAgent).toHaveBeenCalled())
    await expect(runAutomationNow(a.id)).rejects.toThrow('This automation is currently executing')

    // The lock is held while the run is in flight.
    expect(getRunLock(a.id)).toMatchObject({ startedAt: NOW, heartbeatAt: NOW })
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
    release()
    const run = await first

    expect(run.status).toBe('success')
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
    expect(getRunsForAutomation(a.id).filter((r) => r.status === 'success')).toHaveLength(1)
    expect(getRunLock(a.id)).toBeNull()
  })

  it('a live lock from another tab blocks a new run and leaves no duplicate record', async () => {
    const a = await makeAutomation({ nextRunAt: NOW + HOUR })
    const otherRunId = seedLock(a.id, { heartbeatAt: NOW - 30_000 })
    seedRunningRecord(a, otherRunId, NOW - 30_000)

    await expect(runAutomationNow(a.id)).rejects.toThrow('This automation is currently executing')

    expect(provider.runAgent).not.toHaveBeenCalled()
    expect(getRunsForAutomation(a.id)).toHaveLength(1)
    expect(getRunLock(a.id)).toMatchObject({ runId: otherRunId })
  })

  it('a stale lock is released and its abandoned run is marked failed', async () => {
    const a = await makeAutomation({ nextRunAt: NOW + HOUR })
    const staleRunId = seedLock(a.id, {
      heartbeatAt: NOW - 3 * 60 * 1000,
      startedAt: NOW - 3 * 60 * 1000,
    })
    seedRunningRecord(a, staleRunId, NOW - 3 * 60 * 1000)

    const run = await runAutomationNow(a.id)

    expect(run.status).toBe('success')
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
    const stale = getRunsForAutomation(a.id).find((r) => r.id === staleRunId)
    expect(stale).toMatchObject({
      status: 'failed',
      error: expect.stringContaining('stale run lock'),
    })
    expect(getRunLock(a.id)).toBeNull()
  })

  it('refreshes the persisted heartbeat while a run is in flight', async () => {
    const heartbeatCallbacks = []
    vi.spyOn(globalThis, 'setInterval').mockImplementation((fn, ms) => {
      heartbeatCallbacks.push({ fn, ms })
      return 12345
    })
    let release
    provider.runAgent.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ content: 'late', tokens: 1, duration: 1 })
        })
    )
    const a = await makeAutomation({ nextRunAt: NOW + HOUR })

    // The lock and its heartbeat interval are set up synchronously when the run starts.
    const runPromise = runAutomationNow(a.id)
    expect(heartbeatCallbacks).toHaveLength(1)
    expect(heartbeatCallbacks[0].ms).toBe(RUN_LOCK_HEARTBEAT_INTERVAL_MS)

    // Let the run reach the provider. (vi.waitFor cannot be used here: setInterval is
    // mocked in this test, and waitFor polls on an interval.)
    for (let i = 0; i < 50 && provider.runAgent.mock.calls.length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    expect(provider.runAgent).toHaveBeenCalledTimes(1)

    // Twenty seconds pass with the run still going: the heartbeat keeps the lock alive.
    vi.setSystemTime(NOW + 20_000)
    heartbeatCallbacks[0].fn()
    expect(getRunLock(a.id)).toMatchObject({ heartbeatAt: NOW + 20_000 })

    release()
    const run = await runPromise
    expect(run.status).toBe('success')
    expect(getRunLock(a.id)).toBeNull()
  })

  it('treats a lock as stale only after the heartbeat timeout', () => {
    expect(isRunLockStale(null, NOW)).toBe(true)
    expect(isRunLockStale({ runId: 'r', startedAt: NOW, heartbeatAt: NOW }, NOW)).toBe(false)
    expect(
      isRunLockStale(
        { runId: 'r', startedAt: NOW, heartbeatAt: NOW - RUN_LOCK_HEARTBEAT_TIMEOUT_MS },
        NOW
      )
    ).toBe(false)
    expect(
      isRunLockStale(
        { runId: 'r', startedAt: NOW, heartbeatAt: NOW - RUN_LOCK_HEARTBEAT_TIMEOUT_MS - 1 },
        NOW
      )
    ).toBe(true)
    expect(isRunLockStale({ runId: 'r' }, NOW)).toBe(true)
  })

  it('acquireRunLock refuses a live lock and takes over a stale one', () => {
    expect(acquireRunLock('a1', 'run_1', NOW)).toBe(true)
    expect(acquireRunLock('a1', 'run_2', NOW)).toBe(false)
    expect(getRunLock('a1')).toMatchObject({ runId: 'run_1' })
    expect(acquireRunLock('a1', 'run_2', NOW + RUN_LOCK_HEARTBEAT_TIMEOUT_MS + 1)).toBe(true)
    expect(getRunLock('a1')).toMatchObject({ runId: 'run_2' })
  })
})

describe('single-flight interaction with the scheduler', () => {
  it('skips an automation with a live lock and leaves its windows alone', async () => {
    const a = await makeAutomation({ nextRunAt: NOW - 30_000 })
    const otherRunId = seedLock(a.id, { heartbeatAt: NOW - 30_000 })
    seedRunningRecord(a, otherRunId, NOW - 30_000)

    const handled = await checkDueAutomations(NOW)

    expect(handled).toEqual([])
    expect(provider.runAgent).not.toHaveBeenCalled()
    expect(getAutomation(a.id).nextRunAt).toBe(NOW - 30_000)
    expect(getRunsForAutomation(a.id)).toHaveLength(1)
  })

  it('releases a stale lock and runs the due window', async () => {
    const a = await makeAutomation({ nextRunAt: NOW - 30_000 })
    const staleRunId = seedLock(a.id, {
      heartbeatAt: NOW - 3 * 60 * 1000,
      startedAt: NOW - 3 * 60 * 1000,
    })
    seedRunningRecord(a, staleRunId, NOW - 3 * 60 * 1000)

    const handled = await checkDueAutomations(NOW)

    expect(handled).toEqual([{ id: a.id, ran: [NOW - 30_000], skipped: 0, missed: 0 }])
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
    const stale = getRunsForAutomation(a.id).find((r) => r.id === staleRunId)
    expect(stale.status).toBe('failed')
  })

  it('releaseStaleRunLocks keeps live locks and releases stale ones', async () => {
    const live = await makeAutomation({ nextRunAt: NOW + HOUR })
    const stale = await makeAutomation({ nextRunAt: NOW + HOUR })
    seedLock(live.id, { runId: 'run_live', heartbeatAt: NOW - 30_000 })
    const staleRunId = seedLock(stale.id, {
      runId: 'run_stale',
      heartbeatAt: NOW - 3 * 60 * 1000,
      startedAt: NOW - 3 * 60 * 1000,
    })
    seedRunningRecord(stale, staleRunId, NOW - 3 * 60 * 1000)

    expect(releaseStaleRunLocks(NOW)).toBe(1)
    expect(getRunLock(live.id)).toMatchObject({ runId: 'run_live' })
    expect(getRunLock(stale.id)).toBeNull()
    expect(getRunsForAutomation(stale.id).find((r) => r.id === staleRunId).status).toBe('failed')
  })
})
