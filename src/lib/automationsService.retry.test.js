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

import {
  checkDueAutomations,
  createAutomation,
  getAutomation,
  getRunsForAutomation,
  loadAutomations,
  runAutomationNow,
  saveAutomations,
  updateAutomation,
} from './automationsService'

const MIN = 60 * 1000
const DAY = 24 * 60 * MIN
const NOW = Date.UTC(2026, 10, 3, 12, 0, 0)
const notifications = []

async function makeAutomation(overrides = {}) {
  const created = await createAutomation({
    name: 'Daily check',
    agentId: 'a1',
    agentName: 'Agent One',
    schedule: 'daily',
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'sk-test-key',
  })
  const patched = { ...created, nextRunAt: NOW - 30_000, ...overrides }
  saveAutomations([patched, ...loadAutomations().filter((a) => a.id !== created.id)])
  return patched
}

// the attempts of one automation, oldest first
const attempts = (id) =>
  getRunsForAutomation(id)
    .filter((r) => r.status === 'success' || r.status === 'failed')
    .reverse()

async function tickAt(time) {
  vi.setSystemTime(time)
  return checkDueAutomations(time)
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
  notifications.length = 0
  class FakeNotification {
    static permission = 'granted'
    constructor(title, options) {
      notifications.push({ title, body: options?.body })
    }
  }
  window.Notification = FakeNotification
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.setItem('oa_automations_v2', '[]')
  localStorage.setItem('oa_automation_runs_v2', '[]')
})

afterEach(() => {
  vi.useRealTimers()
  delete window.Notification
})

describe('a scheduled run that fails for a transient reason', () => {
  it('is retried inside the same window instead of waiting a full cycle', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValueOnce(
      new Error('The API service is temporarily unavailable.')
    )

    await tickAt(NOW)
    const [first] = attempts(a.id)
    expect(first).toMatchObject({
      status: 'failed',
      attempt: 1,
      maxAttempts: 3,
      decision: 'retry',
      retryAt: NOW + 2 * MIN,
    })
    // the cadence is untouched and the retry is queued
    expect(getAutomation(a.id).nextRunAt).toBe(NOW - 30_000 + DAY)
    expect(getAutomation(a.id).retry).toMatchObject({ window: NOW - 30_000, attempt: 2 })

    // not yet
    await tickAt(NOW + MIN)
    expect(provider.runAgent).toHaveBeenCalledTimes(1)

    await tickAt(NOW + 2 * MIN)
    expect(provider.runAgent).toHaveBeenCalledTimes(2)
    const [, second] = attempts(a.id)
    expect(second).toMatchObject({
      status: 'success',
      attempt: 2,
      decision: 'recovered',
      scheduledFor: NOW - 30_000,
    })
    expect(getAutomation(a.id).retry).toBeNull()
    expect(getAutomation(a.id).consecutiveFailures).toBe(0)
    expect(getAutomation(a.id).enabled).toBe(true)
  })

  it('backs off further before the third attempt, then gives the window up', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue(new Error('Bad gateway'))

    await tickAt(NOW)
    await tickAt(NOW + 2 * MIN)
    const afterSecond = attempts(a.id)[1]
    expect(afterSecond).toMatchObject({ attempt: 2, decision: 'retry', retryAt: NOW + 12 * MIN })

    await tickAt(NOW + 11 * MIN)
    expect(provider.runAgent).toHaveBeenCalledTimes(2)
    await tickAt(NOW + 12 * MIN)
    expect(provider.runAgent).toHaveBeenCalledTimes(3)
    expect(attempts(a.id)[2]).toMatchObject({ attempt: 3, decision: 'gave_up' })

    // nothing more is tried for this window
    await tickAt(NOW + 3 * 60 * MIN)
    expect(provider.runAgent).toHaveBeenCalledTimes(3)
    expect(getAutomation(a.id)).toMatchObject({
      retry: null,
      consecutiveFailures: 1,
      enabled: true,
    })
    expect(getAutomation(a.id).nextRunAt).toBe(NOW - 30_000 + DAY)
  })

  it('does not run a retry twice when ticks overlap', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValueOnce(new Error('Bad gateway'))
    await tickAt(NOW)
    vi.setSystemTime(NOW + 2 * MIN)
    await Promise.all([checkDueAutomations(NOW + 2 * MIN), checkDueAutomations(NOW + 2 * MIN)])
    expect(provider.runAgent).toHaveBeenCalledTimes(2)
    expect(attempts(a.id)).toHaveLength(2)
  })
})

describe('a scheduled run that fails for a reason retrying cannot fix', () => {
  it('is not retried and the decision is recorded', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue(
      new Error('Access forbidden. Your API key may not have the required permissions.')
    )
    await tickAt(NOW)
    await tickAt(NOW + 30 * MIN)
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
    expect(attempts(a.id)[0]).toMatchObject({ attempt: 1, decision: 'gave_up' })
    expect(getAutomation(a.id).retry).toBeNull()
  })

  it('treats a rejected key (an error object without a message) as permanent', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue({ type: 'invalid_api_key', detail: 'nope' })
    await tickAt(NOW)
    const [run] = attempts(a.id)
    expect(run.decision).toBe('gave_up')
    expect(run.error).toMatch(/rejected the API key/)
  })

  it('does not retry when the key is missing from the vault', async () => {
    const a = await makeAutomation({ id: 'auto_nokey', hasKey: true })
    await tickAt(NOW)
    expect(provider.runAgent).not.toHaveBeenCalled()
    expect(attempts(a.id)[0]).toMatchObject({ status: 'failed', decision: 'gave_up' })
  })
})

describe('repeated failures', () => {
  async function failWholeWindow(a, start) {
    saveAutomations(
      loadAutomations().map((x) => (x.id === a.id ? { ...x, nextRunAt: start - 30_000 } : x))
    )
    await tickAt(start)
    await tickAt(start + 2 * MIN)
    await tickAt(start + 12 * MIN)
  }

  it('pause the automation after three failed windows in a row, with a notification', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue(new Error('Bad gateway'))

    await failWholeWindow(a, NOW)
    expect(getAutomation(a.id)).toMatchObject({ consecutiveFailures: 1, enabled: true })
    await failWholeWindow(a, NOW + DAY)
    expect(getAutomation(a.id)).toMatchObject({ consecutiveFailures: 2, enabled: true })
    await failWholeWindow(a, NOW + 2 * DAY)

    expect(getAutomation(a.id)).toMatchObject({
      enabled: false,
      pausedReason: 'repeated_failures',
      consecutiveFailures: 3,
      retry: null,
    })
    expect(attempts(a.id)).toHaveLength(9)
    expect(attempts(a.id)[8]).toMatchObject({ attempt: 3, decision: 'paused' })
    expect(notifications.some((n) => /was paused/.test(n.title))).toBe(true)

    // paused: later ticks do nothing
    await tickAt(NOW + 3 * DAY)
    expect(provider.runAgent).toHaveBeenCalledTimes(9)
  })

  it('are forgotten after one window succeeds', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue(new Error('Bad gateway'))
    await failWholeWindow(a, NOW)
    await failWholeWindow(a, NOW + DAY)
    expect(getAutomation(a.id).consecutiveFailures).toBe(2)

    provider.runAgent.mockResolvedValue({ content: 'ok', tokens: 1, duration: 1 })
    saveAutomations(loadAutomations().map((x) => ({ ...x, nextRunAt: NOW + 2 * DAY - 30_000 })))
    await tickAt(NOW + 2 * DAY)
    expect(getAutomation(a.id).consecutiveFailures).toBe(0)
  })

  it('start from zero when the automation is resumed', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue(new Error('Bad gateway'))
    await failWholeWindow(a, NOW)
    await failWholeWindow(a, NOW + DAY)
    await failWholeWindow(a, NOW + 2 * DAY)
    expect(getAutomation(a.id).enabled).toBe(false)

    await updateAutomation(a.id, { enabled: true })
    expect(getAutomation(a.id)).toMatchObject({
      enabled: true,
      consecutiveFailures: 0,
      pausedReason: null,
      retry: null,
    })
  })
})

describe('what does not count', () => {
  it('a failed manual run is not retried and does not count towards pausing', async () => {
    const a = await makeAutomation({ nextRunAt: NOW + DAY })
    provider.runAgent.mockRejectedValue(new Error('Bad gateway'))
    const run = await runAutomationNow(a.id)
    expect(run.status).toBe('failed')
    expect(run).not.toHaveProperty('decision')
    expect(run).not.toHaveProperty('attempt')
    expect(getAutomation(a.id).retry ?? null).toBeNull()
    expect(getAutomation(a.id).consecutiveFailures ?? 0).toBe(0)
  })

  it('a pending retry is not run once the automation is turned off', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue(new Error('Bad gateway'))
    await tickAt(NOW)
    await updateAutomation(a.id, { enabled: false })
    await tickAt(NOW + 5 * MIN)
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
  })

  it('a successful scheduled run records no decision', async () => {
    const a = await makeAutomation()
    await tickAt(NOW)
    const [run] = attempts(a.id)
    expect(run).toMatchObject({ status: 'success', attempt: 1, maxAttempts: 3 })
    expect(run).not.toHaveProperty('decision')
  })
})
