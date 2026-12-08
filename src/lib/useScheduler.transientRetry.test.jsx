import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ streamAgent: vi.fn() }))

vi.mock('./llmAdapter', () => ({ streamAgent: mocks.streamAgent }))
vi.mock('./resolveAgentModel', () => ({ resolveAgentModel: () => 'm' }))
vi.mock('./useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))

import { MAX_TRANSIENT_RETRIES, TRANSIENT_RETRY_DELAY_MS, useScheduler } from './useScheduler'

const HOUR = 60 * 60 * 1000

const agentDefinition = {
  id: 'agent-1',
  name: 'Reviewer',
  provider: 'any',
  systemPrompt: 'Review.',
  inputs: [{ id: 'topic', label: 'Topic' }],
}

const failure = (props) => Object.assign(new Error('provider said no'), props)

function setup() {
  const hook = renderHook(() => useScheduler({ autoRun: false }))
  let job
  act(() => {
    job = hook.result.current.addJob({
      agentId: 'agent-1',
      agentName: 'Reviewer',
      agentDefinition,
      inputs: { topic: 'x' },
      provider: 'openai',
      model: 'm',
      apiKey: 'sk-test',
      schedule: 'hourly',
      label: 'Hourly',
    })
  })
  return { hook, job }
}

const current = (hook, id) => ({
  ...hook.result.current.jobs.find((j) => j.id === id),
  apiKey: 'sk-test',
})

const runJob = (hook, id, trigger = 'scheduled') =>
  act(async () => {
    await hook.result.current.runJob(current(hook, id), { trigger })
  })

describe('scheduled runs and temporary failures', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    mocks.streamAgent.mockReset()
  })

  it('schedules a quick retry after a temporary failure instead of waiting a full slot', async () => {
    const { hook, job } = setup()
    mocks.streamAgent.mockRejectedValue(failure({ type: 'timeout' }))
    const before = Date.now()

    await runJob(hook, job.id)

    const saved = current(hook, job.id)
    expect(saved.retryCount).toBe(1)
    expect(saved.nextRunAt - before).toBeGreaterThanOrEqual(TRANSIENT_RETRY_DELAY_MS)
    expect(saved.nextRunAt - before).toBeLessThan(HOUR)
    expect(hook.result.current.results[0]).toMatchObject({ transient: true })
  })

  it('goes back to the normal schedule after the retries are used up', async () => {
    const { hook, job } = setup()
    mocks.streamAgent.mockRejectedValue(failure({ status: 503 }))

    for (let i = 0; i < MAX_TRANSIENT_RETRIES; i++) await runJob(hook, job.id)
    expect(current(hook, job.id).retryCount).toBe(MAX_TRANSIENT_RETRIES)

    const before = Date.now()
    await runJob(hook, job.id)

    const saved = current(hook, job.id)
    expect(saved.retryCount).toBe(0)
    expect(saved.nextRunAt - before).toBeGreaterThanOrEqual(HOUR)
  })

  it('does not retry sooner for a permanent failure', async () => {
    const { hook, job } = setup()
    mocks.streamAgent.mockRejectedValue(failure({ type: 'invalid_api_key' }))
    const before = Date.now()

    await runJob(hook, job.id)

    const saved = current(hook, job.id)
    expect(saved.retryCount).toBe(0)
    expect(saved.nextRunAt - before).toBeGreaterThanOrEqual(HOUR)
    expect(hook.result.current.results[0]).toMatchObject({ transient: false })
  })

  it('does not retry sooner after a manual run', async () => {
    const { hook, job } = setup()
    mocks.streamAgent.mockRejectedValue(failure({ type: 'timeout' }))
    const before = Date.now()

    await runJob(hook, job.id, 'manual')

    expect(current(hook, job.id).retryCount).toBe(0)
    expect(current(hook, job.id).nextRunAt - before).toBeGreaterThanOrEqual(HOUR)
  })

  it('clears the retry count after a successful run', async () => {
    const { hook, job } = setup()
    mocks.streamAgent.mockRejectedValueOnce(failure({ type: 'timeout' }))
    mocks.streamAgent.mockResolvedValueOnce({ content: 'fine', duration: 1 })

    await runJob(hook, job.id)
    expect(current(hook, job.id).retryCount).toBe(1)
    await runJob(hook, job.id)

    expect(current(hook, job.id).retryCount).toBe(0)
    expect(hook.result.current.results[0]).toMatchObject({ error: null, transient: false })
  })
})
