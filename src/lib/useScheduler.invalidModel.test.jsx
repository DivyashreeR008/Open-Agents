import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  streamAgent: vi.fn(),
  recordAnalyticsRun: vi.fn(),
}))

vi.mock('./llmAdapter', () => ({
  streamAgent: mocks.streamAgent,
}))

vi.mock('./useAnalytics', () => ({
  recordAnalyticsRun: mocks.recordAnalyticsRun,
}))

import { useScheduler } from './useScheduler'

const agentDefinition = {
  id: 'agent-1',
  name: 'Code Reviewer',
  category: 'Engineering',
  provider: 'any',
  systemPrompt: 'Review carefully.',
  inputs: [{ id: 'topic', label: 'Topic' }],
}

describe('useScheduler saved model validation', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    mocks.streamAgent.mockReset()
    mocks.recordAnalyticsRun.mockReset()
    mocks.streamAgent.mockResolvedValue({ content: 'Model output', duration: 10 })
  })

  it('rejects an unsupported saved model before calling the provider', async () => {
    const { result } = renderHook(() => useScheduler({ autoRun: false }))

    let job
    act(() => {
      job = result.current.addJob({
        agentId: 'agent-1',
        agentName: 'Code Reviewer',
        agentDefinition,
        inputs: { topic: 'Authentication' },
        provider: 'openai',
        model: 'future-model',
        apiKey: 'sk-secret',
        schedule: 'daily',
        label: 'Daily review',
      })
    })

    let run
    await act(async () => {
      run = await result.current.runJob(job)
    })

    expect(mocks.streamAgent).not.toHaveBeenCalled()
    expect(run.error).toContain('The selected model "future-model" is not supported by OpenAI.')
    expect(run.error).toContain('src/lib/resolveAgentModel.js')
    expect(result.current.results[0].error).toBe(run.error)
  })
})
