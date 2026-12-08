import { beforeEach, describe, expect, it, vi } from 'vitest'

const provider = vi.hoisted(() => ({ runAgent: vi.fn() }))

vi.mock('./llmAdapter', () => ({ runAgent: provider.runAgent }))
vi.mock('./useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))

import { runBatch } from './batchRunner'

const agent = {
  id: 'a1',
  name: 'Agent',
  category: 'Engineering',
  inputs: [{ id: 'topic', label: 'Topic' }],
}

const failure = (props) => Object.assign(new Error('provider said no'), props)

async function run(items, onItemUpdate) {
  await runBatch({
    items,
    agent,
    fixedInputs: {},
    batchFieldId: 'topic',
    provider: 'openai',
    model: 'm',
    apiKey: 'k',
    systemPrompt: 's',
    concurrency: 1,
    onItemUpdate,
  })
}

describe('runBatch failures', () => {
  beforeEach(() => provider.runAgent.mockReset())

  it('marks temporary failures as transient and permanent ones as not', async () => {
    provider.runAgent
      .mockRejectedValueOnce(failure({ type: 'timeout' }))
      .mockRejectedValueOnce(failure({ type: 'rate_limited', status: 429 }))
      .mockRejectedValueOnce(failure({ status: 503 }))
      .mockRejectedValueOnce(failure({ type: 'network' }))
      .mockRejectedValueOnce(failure({ type: 'quota_exhausted', status: 429 }))
      .mockRejectedValueOnce(failure({ type: 'invalid_api_key' }))
      .mockRejectedValueOnce(failure({ status: 400 }))
    const failed = {}

    await run(['a', 'b', 'c', 'd', 'e', 'f', 'g'], (index, patch) => {
      if (patch.status === 'failed') failed[index] = patch.transient
    })

    expect(failed).toEqual({ 0: true, 1: true, 2: true, 3: true, 4: false, 5: false, 6: false })
  })

  it('keeps going after a transient failure so a later row can still finish', async () => {
    provider.runAgent
      .mockRejectedValueOnce(failure({ status: 503 }))
      .mockResolvedValueOnce({ content: 'ok', duration: 1 })
    const updates = []

    await run(['a', 'b'], (index, patch) => updates.push([index, patch.status, patch.transient]))

    expect(updates).toContainEqual([0, 'failed', true])
    expect(updates).toContainEqual([1, 'done', undefined])
  })
})
