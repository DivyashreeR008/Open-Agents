import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ streamAgent: vi.fn() }))

vi.mock('./llmAdapter', () => ({ streamAgent: mocks.streamAgent }))
vi.mock('./resolveAgentModel', () => ({ resolveAgentModel: () => 'model' }))
vi.mock('./useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))

import { MISSING_KEY_MESSAGE, useScheduler } from './useScheduler'

const DAY = 24 * 60 * 60 * 1000
const notifications = []

class MockNotification {
  static permission = 'granted'
  constructor(title, options) {
    notifications.push({ title, body: options?.body })
  }
}

const agentDefinition = {
  id: 'agent-1',
  name: 'Reviewer',
  provider: 'any',
  systemPrompt: 'Review.',
  inputs: [{ id: 'topic', label: 'Topic' }],
}

function seedJob(overrides = {}) {
  const job = {
    id: 'job-1',
    agentId: 'agent-1',
    agentName: 'Reviewer',
    agentDefinition,
    inputs: { topic: 'Auth' },
    provider: 'openai',
    model: 'm',
    schedule: 'daily',
    label: 'Daily review',
    createdAt: Date.now() - 10_000,
    lastRunAt: null,
    nextRunAt: Date.now() - 1_000,
    enabled: true,
    ...overrides,
  }
  localStorage.setItem('oa_scheduled_jobs', JSON.stringify([job]))
  return job
}

const storedResults = () => JSON.parse(localStorage.getItem('oa_scheduler_results') || '[]')

describe('a scheduled job whose key is gone', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    notifications.length = 0
    mocks.streamAgent.mockReset()
    mocks.streamAgent.mockResolvedValue({ content: 'out', duration: 5 })
    MockNotification.permission = 'granted'
    window.Notification = MockNotification
  })

  afterEach(() => {
    delete window.Notification
  })

  it('flags the job as needing a key and does not store that flag', () => {
    seedJob()
    const { result } = renderHook(() => useScheduler({ autoRun: false }))
    expect(result.current.jobs[0].missingKey).toBe(true)
    expect(JSON.parse(localStorage.getItem('oa_scheduled_jobs'))[0]).not.toHaveProperty(
      'missingKey'
    )
  })

  it('records a skipped result with the reason, notifies, and moves the schedule on once', async () => {
    seedJob()
    const { result } = renderHook(() => useScheduler())

    await waitFor(() => expect(result.current.results).toHaveLength(1))
    expect(mocks.streamAgent).not.toHaveBeenCalled()
    expect(result.current.results[0]).toMatchObject({
      jobId: 'job-1',
      trigger: 'scheduled',
      skipped: true,
      error: MISSING_KEY_MESSAGE,
    })
    expect(notifications).toHaveLength(1)
    expect(notifications[0].title).toContain('Daily review')

    const [job] = JSON.parse(localStorage.getItem('oa_scheduled_jobs'))
    expect(job.nextRunAt).toBeGreaterThan(Date.now() + DAY - 60_000)
    expect(job.enabled).toBe(true)
    expect(storedResults()).toHaveLength(1)
  })

  it('does not record anything for a job that is not due yet, or is disabled', async () => {
    seedJob({ nextRunAt: Date.now() + DAY })
    const { result, unmount } = renderHook(() => useScheduler())
    await act(async () => {})
    expect(result.current.results).toHaveLength(0)
    unmount()

    seedJob({ enabled: false })
    const second = renderHook(() => useScheduler())
    await act(async () => {})
    expect(second.result.current.results).toHaveLength(0)
    expect(notifications).toHaveLength(0)
  })

  it('still records the skip when notifications are blocked', async () => {
    MockNotification.permission = 'denied'
    seedJob()
    const { result } = renderHook(() => useScheduler())
    await waitFor(() => expect(result.current.results).toHaveLength(1))
    expect(notifications).toHaveLength(0)
  })

  it('restoring the key clears the flag and keeps the key out of local storage', () => {
    seedJob()
    const { result } = renderHook(() => useScheduler({ autoRun: false }))
    act(() => result.current.restoreJobKey('job-1', 'sk-new'))

    expect(result.current.jobs[0]).toMatchObject({ apiKey: 'sk-new', missingKey: false })
    expect(sessionStorage.getItem('oa_scheduler_key_job-1')).toBe('sk-new')
    expect(localStorage.getItem('oa_scheduled_jobs')).not.toContain('sk-new')
  })

  it('ignores an empty key', () => {
    seedJob()
    const { result } = renderHook(() => useScheduler({ autoRun: false }))
    act(() => result.current.restoreJobKey('job-1', ''))
    expect(result.current.jobs[0].missingKey).toBe(true)
  })

  it('runs the job on the next check once its key is back', async () => {
    seedJob()
    sessionStorage.setItem('oa_scheduler_key_job-1', 'sk-back')
    renderHook(() => useScheduler())
    await waitFor(() => expect(mocks.streamAgent).toHaveBeenCalledTimes(1))
  })
})
