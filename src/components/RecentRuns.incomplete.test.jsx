import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import RecentRuns from './RecentRuns'

// Saved runs whose response was cut off must be marked in Recent runs (#34).
const run = (overrides) => ({
  agentName: 'Contract Drafter',
  provider: 'openai',
  output: 'Some output',
  timestamp: Date.now() - 30_000,
  ...overrides,
})

describe('RecentRuns: incomplete output', () => {
  it('marks cut off and filtered runs, and leaves finished and older runs unmarked', () => {
    render(
      <RecentRuns
        history={[
          run({ id: 'cut', finishReason: 'length' }),
          run({ id: 'filtered', finishReason: 'content_filter' }),
          run({ id: 'finished', finishReason: 'stop' }),
          run({ id: 'legacy' }),
        ]}
        onRerun={vi.fn()}
        onCopy={vi.fn()}
        onDelete={vi.fn()}
        onClearAll={vi.fn()}
      />
    )
    const [cut, filtered, finished, legacy] = screen.getAllByRole('article')

    expect(within(cut).getByText('Cut off')).toHaveAttribute(
      'title',
      expect.stringMatching(/length limit/i)
    )
    expect(within(filtered).getByText('Filtered')).toBeInTheDocument()
    for (const article of [finished, legacy]) {
      expect(within(article).queryByText(/cut off|filtered|ended early/i)).toBeNull()
    }
  })
})
