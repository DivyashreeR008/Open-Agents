import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ streamAgent: vi.fn() }))
vi.mock('./llmAdapter', () => ({ streamAgent: mocks.streamAgent }))
vi.mock('./useAnalytics', () => ({ recordAnalyticsRun: vi.fn() }))

import { generateCustomSuite } from './customSuiteGenerator'

describe('generateCustomSuite unknown provider', () => {
  it('falls back to the Gemini default model and strips a BOM and fences', async () => {
    const suite = {
      title: 'Plan',
      description: 'Do it',
      agents: [{ id: 'agent-1', reason: 'Fits the goal.' }],
    }
    mocks.streamAgent.mockResolvedValue({
      content: `\uFEFF\`\`\`json\n${JSON.stringify(suite)}\n\`\`\``,
      duration: 12,
    })

    await expect(generateCustomSuite('ship a feature', 'key', 'unknown')).resolves.toEqual(suite)
    expect(mocks.streamAgent).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'unknown', model: 'gemini-2.5-flash' })
    )
  })
})
