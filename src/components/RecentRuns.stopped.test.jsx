import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import RecentRuns from './RecentRuns'

// A stopped run must be identifiable in Recent runs (#4).
const run = (overrides) => ({
  agentName: 'Code Reviewer',
  provider: 'openai',
  output: 'Some output',
  timestamp: Date.now() - 30_000,
  ...overrides,
})

function renderRuns(history) {
  render(
    <RecentRuns
      history={history}
      onRerun={vi.fn()}
      onCopy={vi.fn()}
      onDelete={vi.fn()}
      onClearAll={vi.fn()}
    />
  )
  return screen.getAllByRole('article')
}

describe('RecentRuns: stopped runs', () => {
  it('marks a stopped run and leaves completed and older runs unmarked', () => {
    const [stopped, completed, legacy] = renderRuns([
      run({ id: 'stopped', output: 'partial answer', status: 'stopped' }),
      run({ id: 'completed', status: 'success' }),
      run({ id: 'legacy' }),
    ])

    const label = within(stopped).getByText('Stopped')
    expect(label).toHaveAttribute('title', expect.stringMatching(/output is partial/i))
    expect(within(completed).queryByText('Stopped')).toBeNull()
    expect(within(legacy).queryByText('Stopped')).toBeNull()
  })
})
