import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Navbar from '../components/Navbar'
import AnalyticsPage from './AnalyticsPage'
import { useSessionSpend } from '../lib/useSessionSpend'
import { formatCost } from '../lib/formatting'

function SpendWriter() {
  const { addRun } = useSessionSpend()
  return (
    <button
      type="button"
      onClick={() =>
        addRun({
          runId: 'agent-1_sync',
          agentId: 'agent-1',
          agentName: 'Sync Agent',
          provider: 'openai',
          model: 'gpt-4o',
          inputTokens: 1000,
          outputTokens: 500,
          inputCost: 0.1,
          outputCost: 0.2,
          usageSource: 'reported',
        })
      }
    >
      Record test run
    </button>
  )
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

describe('Navbar and AnalyticsPage same-tab session spend sync', () => {
  it('updates and resets both views when oa_session_spend_update fires in the same tab', async () => {
    render(
      <MemoryRouter initialEntries={['/analytics']}>
        <Navbar sidebarOpen={false} setSidebarOpen={() => {}} />
        <SpendWriter />
        <AnalyticsPage />
      </MemoryRouter>
    )

    expect(screen.queryByRole('button', { name: 'Session spend' })).not.toBeInTheDocument()
    expect(screen.queryByText('Token Usage & Cost (This Session)')).not.toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Record test run' }))
    })

    const navSpend = screen.getByRole('button', { name: 'Session spend' })
    expect(navSpend).toHaveTextContent(formatCost(0.3, { symbol: false }))
    expect(screen.getByText('Token Usage & Cost (This Session)')).toBeInTheDocument()
    expect(screen.getByText('Estimated cost (session)').previousElementSibling).toHaveTextContent(
      formatCost(0.3)
    )

    // Resetting from Navbar propagates to AnalyticsPage in the same tab
    fireEvent.click(navSpend)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Reset/i }))
    })

    expect(screen.queryByRole('button', { name: 'Session spend' })).not.toBeInTheDocument()
    expect(screen.queryByText('Token Usage & Cost (This Session)')).not.toBeInTheDocument()
  })
})
