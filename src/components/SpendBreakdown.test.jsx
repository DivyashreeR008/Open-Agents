import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SpendBreakdown from './SpendBreakdown'

const emptySummary = {
  reported: 0,
  estimated: 0,
  unattributed: 0,
  estimatedComponents: 0,
  unknownComponents: 0,
}

function renderBreakdown({ runs = [], totalSpend = 0, summary = {}, onReset = () => {} } = {}) {
  return render(
    <SpendBreakdown
      runs={runs}
      totalSpend={totalSpend}
      summary={{ ...emptySummary, ...summary }}
      onReset={onReset}
    />
  )
}

const runItems = () => screen.queryAllByRole('listitem')

describe('SpendBreakdown', () => {
  it('hides the conditional rows and notes when there is nothing to report', () => {
    renderBreakdown()

    expect(screen.queryByText('Source unknown')).not.toBeInTheDocument()
    expect(screen.queryByText(/Includes estimates/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Incomplete:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Showing newest/)).not.toBeInTheDocument()
  })

  it('shows the formatted total spend as the recorded subtotal', () => {
    renderBreakdown({ totalSpend: 12.5 })

    expect(screen.getByText('Recorded subtotal').nextElementSibling).toHaveTextContent(/^\$12\.50$/)
  })

  it('shows the Source unknown row with the unattributed amount', () => {
    renderBreakdown({ summary: { unattributed: 1.25 } })

    expect(screen.getByText('Source unknown').nextElementSibling).toHaveTextContent('$1.25')
  })

  it('shows the estimate note when a component was estimated', () => {
    renderBreakdown({ summary: { estimatedComponents: 1 } })

    expect(screen.getByText(/Includes estimates from token counts/)).toBeInTheDocument()
  })

  it.each([
    [1, 'Incomplete: 1 input/output cost component unknown.'],
    [2, 'Incomplete: 2 input/output cost components unknown.'],
  ])('warns about %i unknown cost components', (unknownComponents, warning) => {
    renderBreakdown({ summary: { unknownComponents } })

    expect(screen.getByText(/Incomplete:/)).toHaveTextContent(warning)
  })

  it.each([
    [1, '1 run'],
    [2, '2 runs'],
  ])('counts %i retained runs', (count, label) => {
    renderBreakdown({ runs: Array.from({ length: count }, () => ({})) })

    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('lists all 10 runs without the truncation note', () => {
    renderBreakdown({ runs: Array.from({ length: 10 }, () => ({})) })

    expect(runItems()).toHaveLength(10)
    expect(screen.queryByText(/Showing newest/)).not.toBeInTheDocument()
  })

  it('lists only the first 10 of more runs and says so', () => {
    const runs = Array.from({ length: 11 }, (_, i) => ({ model: `model-${i}` }))
    renderBreakdown({ runs })

    expect(runItems()).toHaveLength(10)
    expect(screen.getByText('model-9')).toBeInTheDocument()
    expect(screen.queryByText('model-10')).not.toBeInTheDocument()
    expect(screen.getByText('Showing newest 10 of 11 runs')).toBeInTheDocument()
  })

  it('shows Unknown for a run with no cost or provenance', () => {
    renderBreakdown({ runs: [{}] })

    const [item] = runItems()
    expect(item).toHaveTextContent('Source unknown · Unknown')
    expect(item).toHaveTextContent('Input: unknown; output: unknown')
  })

  it('shows the total of an older run that has a cost but no provenance', () => {
    renderBreakdown({ runs: [{ totalCost: 0.5 }] })

    expect(runItems()[0]).toHaveTextContent('Source unknown · $0.5')
  })

  it('shows the source and amount of reported and estimated costs', () => {
    const run = (input, output) => ({
      inputCost: 0.25,
      outputCost: 0.5,
      totalCost: 0.75,
      costProvenance: { version: 1, input, output },
    })
    renderBreakdown({
      runs: [
        run('reported', 'reported'),
        run('estimated', 'estimated'),
        run('reported', 'estimated'),
      ],
    })

    const [reported, estimated, mixed] = runItems()
    expect(reported).toHaveTextContent('Reported · $0.75')
    expect(reported).toHaveTextContent('Input: reported $0.25; output: reported $0.5')
    expect(estimated).toHaveTextContent('Estimated · $0.75')
    expect(estimated).toHaveTextContent('Input: estimated $0.25; output: estimated $0.5')
    expect(mixed).toHaveTextContent('Mixed · $0.75')
    expect(mixed).toHaveTextContent('Input: reported $0.25; output: estimated $0.5')
  })

  it('calls onReset when Reset is clicked', () => {
    const onReset = vi.fn()
    renderBreakdown({ onReset })

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))

    expect(onReset).toHaveBeenCalledTimes(1)
  })
})
