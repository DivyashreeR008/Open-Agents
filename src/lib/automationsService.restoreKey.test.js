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
  removeAutomationKey,
  runAutomationNow,
  saveAutomations,
} from './automationsService'

const DAY = 24 * 60 * 60 * 1000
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
  vi.stubGlobal('Notification', FakeNotification)
  window.Notification = FakeNotification
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.setItem('oa_automations_v2', '[]')
  localStorage.setItem('oa_automation_runs_v2', '[]')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.stubGlobal('crypto', webcrypto)
})

describe('a scheduled automation whose key is gone', () => {
  it('records the skipped window with its reason and tells the user', async () => {
    const a = await makeAutomation({ hasKey: false })
    await checkDueAutomations(NOW)

    expect(provider.runAgent).not.toHaveBeenCalled()
    const [skipped] = getRunsForAutomation(a.id)
    expect(skipped).toMatchObject({ status: 'skipped', reason: 'no_key', skippedCount: 1 })
    expect(notifications).toHaveLength(1)
    expect(notifications[0].title).toContain('Daily check')
    expect(notifications[0].body).toMatch(/API key/)
  })

  it('does not notify again for the same window on the next tick', async () => {
    await makeAutomation({ hasKey: false })
    await checkDueAutomations(NOW)
    await checkDueAutomations(NOW + 60_000)
    expect(notifications).toHaveLength(1)
  })

  it('does not notify when notifications are not allowed, and still records the skip', async () => {
    window.Notification.permission = 'denied'
    const a = await makeAutomation({ hasKey: false })
    await checkDueAutomations(NOW)
    expect(notifications).toHaveLength(0)
    expect(getRunsForAutomation(a.id)[0].status).toBe('skipped')
  })

  it('does not report a paused automation', async () => {
    const a = await makeAutomation({ hasKey: false, enabled: false })
    await checkDueAutomations(NOW)
    expect(getRunsForAutomation(a.id)).toHaveLength(0)
    expect(notifications).toHaveLength(0)
  })

  it('runs normally again once the key is restored', async () => {
    const a = await makeAutomation({ hasKey: false })
    await checkDueAutomations(NOW)
    const { updateAutomation } = await import('./automationsService')
    await updateAutomation(a.id, { apiKey: 'sk-new-key' })
    expect(getAutomation(a.id).hasKey).toBe(true)

    await checkDueAutomations(NOW + DAY)
    expect(provider.runAgent).toHaveBeenCalledTimes(1)
  })
})

describe('an automation that still claims a key the vault no longer has', () => {
  it('marks the automation as needing a key after the run fails for it', async () => {
    const a = await makeAutomation()
    removeAutomationKey(a.id)
    expect(getAutomation(a.id).hasKey).toBe(true)

    const run = await runAutomationNow(a.id)

    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/API Key is missing/i)
    expect(getAutomation(a.id).hasKey).toBe(false)
  })

  it('keeps hasKey when the run fails for another reason', async () => {
    const a = await makeAutomation()
    provider.runAgent.mockRejectedValue(new Error('boom'))
    const run = await runAutomationNow(a.id)
    expect(run.status).toBe('failed')
    expect(getAutomation(a.id).hasKey).toBe(true)
  })
})
