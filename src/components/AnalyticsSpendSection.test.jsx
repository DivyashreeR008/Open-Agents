import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import AnalyticsSpendSection from './AnalyticsSpendSection'
import { expectNoA11yViolations } from '../test/a11y'

const baseSpend = (overrides = {}) => ({
  totalCost: 0.15,
  reported: 0.1,
  estimated: 0.05,
  unattributed: 0,
  reportedComponents: 2,
  estimatedComponents: 2,
  unknownComponents: 0,
  totalTokens: 2500,
  runsWithCost: 2,
  runsWithoutCost: 0,
  byAgent: [
    {
      agentId: 'a1',
      agentName: 'Researcher',
      runCount: 1,
      knownRuns: 1,
      totalCost: 0.1,
      reported: 0.1,
      estimated: 0,
      unattributed: 0,
      unknownComponents: 0,
    },
    {
      agentId: 'a2',
      agentName: 'Legacy Agent',
      runCount: 1,
      knownRuns: 0,
      totalCost: 0,
      reported: 0,
      estimated: 0,
      unattributed: 0,
      unknownComponents: 2,
    },
  ],
  byProvider: [
    {
      name: 'openai',
      runCount: 1,
      knownRuns: 1,
      totalCost: 0.1,
      reported: 0.1,
      estimated: 0,
      unattributed: 0,
      unknownComponents: 0,
    },
    {
      name: 'anthropic',
      runCount: 1,
      knownRuns: 1,
      totalCost: 0.05,
      reported: 0,
      estimated: 0.05,
      unattributed: 0,
      unknownComponents: 0,
    },
  ],
  byModel: [
    {
      model: 'gpt-4o',
      runCount: 1,
      knownRuns: 1,
      totalCost: 0.1,
      reported: 0.1,
      estimated: 0,
      unattributed: 0,
      unknownComponents: 0,
    },
    {
      model: 'claude-3-5-sonnet-20241022',
      runCount: 1,
      knownRuns: 1,
      totalCost: 0.05,
      reported: 0,
      estimated: 0.05,
      unattributed: 0,
      unknownComponents: 0,
    },
  ],
  ...overrides,
})

describe('AnalyticsSpendSection', () => {
  it('renders spending totals, provenance, groups, and agent navigation', async () => {
    const navigate = vi.fn()
    const { container } = render(
      <AnalyticsSpendSection
        spend={baseSpend()}
        totalRuns={2}
        timeRange="all"
        timeRangeLabel="All Time"
        sessionTotal={0.15}
        sessionRunCount={2}
        navigate={navigate}
      />
    )

    expect(screen.getByRole('heading', { name: 'Spending (All Time)' })).toBeInTheDocument()
    expect(screen.getByText(/Cost known for 2 of 2 runs · 0 unknown/)).toBeInTheDocument()
    expect(screen.getByText('Matches the current Navbar session counter.')).toBeInTheDocument()
    expect(screen.getByText('2,500')).toBeInTheDocument()

    const byAgent = screen.getByRole('region', { name: 'Spending by agent (All Time), scrollable' })
    expect(within(byAgent).getByText('Researcher')).toBeInTheDocument()
    expect(within(byAgent).getByText('Legacy Agent')).toBeInTheDocument()
    expect(within(byAgent).getByText('Unknown')).toBeInTheDocument()

    fireEvent.click(within(byAgent).getByRole('button', { name: /Researcher/ }))
    expect(navigate).toHaveBeenCalledWith('/agent/a1')

    expect(
      within(
        screen.getByRole('region', { name: 'Spending by provider (All Time), scrollable' })
      ).getByText('OpenAI')
    ).toBeInTheDocument()
    expect(
      within(
        screen.getByRole('region', { name: 'Spending by model (All Time), scrollable' })
      ).getByText('claude-3-5-sonnet-20241022')
    ).toBeInTheDocument()

    await expectNoA11yViolations(container)
  })

  it('shows Unknown (never $0.00) when every run has unknown cost', () => {
    render(
      <AnalyticsSpendSection
        spend={baseSpend({
          totalCost: 0,
          reported: 0,
          estimated: 0,
          reportedComponents: 0,
          estimatedComponents: 0,
          unknownComponents: 4,
          runsWithCost: 0,
          runsWithoutCost: 2,
          byAgent: [
            {
              agentId: 'a-old',
              agentName: 'Old Agent',
              runCount: 2,
              knownRuns: 0,
              totalCost: 0,
              reported: 0,
              estimated: 0,
              unattributed: 0,
              unknownComponents: 4,
            },
          ],
          byProvider: [],
          byModel: [],
        })}
        totalRuns={2}
        timeRange="all"
        timeRangeLabel="All Time"
      />
    )

    const summary = screen.getByRole('list', { name: 'Spending summary (All Time)' })
    expect(
      within(summary).getByText('Recorded spend (All Time)').previousElementSibling
    ).toHaveTextContent('Unknown')
    expect(within(summary).getByText('Reported').previousElementSibling).toHaveTextContent('—')
    expect(within(summary).getByText('Estimated').previousElementSibling).toHaveTextContent('—')
    expect(within(summary).queryByText('$0.00')).not.toBeInTheDocument()
    expect(screen.getByText(/4 input\/output cost components unknown/)).toBeInTheDocument()
    expect(screen.getByText('No provider spend data')).toBeInTheDocument()
    expect(screen.getByText('No model spend data')).toBeInTheDocument()
  })

  it('shows $0.00 for a genuine reported zero-cost receipt', () => {
    render(
      <AnalyticsSpendSection
        spend={baseSpend({
          totalCost: 0,
          reported: 0,
          estimated: 0,
          reportedComponents: 2,
          estimatedComponents: 0,
          unknownComponents: 0,
          runsWithCost: 1,
          runsWithoutCost: 0,
        })}
        totalRuns={1}
        timeRange="all"
        timeRangeLabel="All Time"
        sessionTotal={0}
        sessionRunCount={1}
      />
    )

    const summary = screen.getByRole('list', { name: 'Spending summary (All Time)' })
    expect(
      within(summary).getByText('Recorded spend (All Time)').previousElementSibling
    ).toHaveTextContent('$0.00')
    expect(within(summary).getByText('Reported').previousElementSibling).toHaveTextContent('$0.00')
    expect(within(summary).getByText('Estimated').previousElementSibling).toHaveTextContent('$0.00')
    expect(screen.getByText('Matches the current Navbar session counter.')).toBeInTheDocument()
  })

  it('explains scope differences for filtered time ranges and mismatched session totals', () => {
    const { rerender } = render(
      <AnalyticsSpendSection
        spend={baseSpend({ totalCost: 0.05 })}
        totalRuns={1}
        timeRange="7d"
        timeRangeLabel="Last 7 Days"
        sessionTotal={0.2}
        sessionRunCount={3}
      />
    )
    expect(
      screen.getByText(
        /Showing Last 7 Days usage spend\. The Navbar session counter tracks cumulative/
      )
    ).toBeInTheDocument()

    rerender(
      <AnalyticsSpendSection
        spend={baseSpend({ totalCost: 0.05 })}
        totalRuns={1}
        timeRange="all"
        timeRangeLabel="All Time"
        sessionTotal={0.2}
        sessionRunCount={3}
      />
    )
    expect(
      screen.getByText(/Session total differs because it includes cumulative runs kept outside/)
    ).toBeInTheDocument()
  })

  it('qualifies session counter match when some runs have unknown cost', () => {
    render(
      <AnalyticsSpendSection
        spend={baseSpend({
          totalCost: 0.1,
          runsWithCost: 1,
          runsWithoutCost: 1,
          unknownComponents: 2,
        })}
        totalRuns={2}
        timeRange="all"
        timeRangeLabel="All Time"
        sessionTotal={0.1}
        sessionRunCount={1}
      />
    )

    expect(screen.getByText(/Cost known for 1 of 2 runs · 1 unknown/)).toBeInTheDocument()
    expect(
      screen.getByText('Matches the Navbar session counter for priced runs.')
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Matches the current Navbar session counter.')
    ).not.toBeInTheDocument()
  })
})
