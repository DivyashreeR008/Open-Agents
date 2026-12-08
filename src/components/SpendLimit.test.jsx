import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { SpendLimitControl, SpendLimitWarning } from './SpendLimit'
import Navbar from './Navbar'
import { useSessionSpend } from '../lib/useSessionSpend'
import { expectNoA11yViolations } from '../test/a11y'

beforeEach(() => localStorage.clear())

describe('SpendLimitWarning', () => {
  it.each([
    [null, 5],
    [undefined, 5],
    [10, 5],
    [10, 9.999],
  ])('is silent for limit %j and spend %j', (limit, spend) => {
    const { container } = render(<SpendLimitWarning totalSpend={spend} limit={limit} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says the limit is reached at the limit and exceeded above it', () => {
    const { rerender } = render(<SpendLimitWarning totalSpend={5} limit={5} />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Spending limit reached: $5.00 spent of $5.00.'
    )

    rerender(<SpendLimitWarning totalSpend={7.5} limit={5} />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Over your spending limit: $7.50 spent of $5.00.'
    )
  })
})

function Harness() {
  const { limit, setLimit, removeLimit } = useSessionSpend()
  return (
    <SpendLimitControl
      key={limit ?? 'none'}
      limit={limit}
      onSetLimit={setLimit}
      onRemoveLimit={removeLimit}
    />
  )
}

describe('SpendLimitControl', () => {
  it('sets, changes and removes the limit, and shows the stored value', () => {
    render(<Harness />)
    const input = screen.getByLabelText('Session spend limit (USD)')
    expect(input).toHaveValue(null)
    expect(screen.queryByRole('button', { name: 'Remove limit' })).not.toBeInTheDocument()

    fireEvent.change(input, { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }))
    expect(JSON.parse(localStorage.getItem('oa_session_spend_limit'))).toBe(3)
    expect(screen.getByLabelText('Session spend limit (USD)')).toHaveValue(3)

    fireEvent.change(screen.getByLabelText('Session spend limit (USD)'), {
      target: { value: '4.5' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update limit' }))
    expect(JSON.parse(localStorage.getItem('oa_session_spend_limit'))).toBe(4.5)

    fireEvent.click(screen.getByRole('button', { name: 'Remove limit' }))
    expect(localStorage.getItem('oa_session_spend_limit')).toBeNull()
    expect(screen.getByLabelText('Session spend limit (USD)')).toHaveValue(null)
  })

  it.each(['0', '-5', 'abc', '2000000'])('refuses %j with an announced error', (value) => {
    render(<Harness />)
    const input = screen.getByLabelText('Session spend limit (USD)')
    fireEvent.change(input, { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/above zero/)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(localStorage.getItem('oa_session_spend_limit')).toBeNull()
  })

  it('asks for an amount when submitted empty, and clears the error on typing', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount above zero')

    fireEvent.change(screen.getByLabelText('Session spend limit (USD)'), {
      target: { value: '1' },
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('has no accessibility violations with and without an error', async () => {
    const { container } = render(<Harness />)
    await expectNoA11yViolations(container)
    fireEvent.click(screen.getByRole('button', { name: 'Set limit' }))
    await expectNoA11yViolations(container)
  })
})

function seedSpend(total) {
  localStorage.setItem(
    'oa_session_spend',
    JSON.stringify({
      runs: [
        {
          model: 'gpt-4o-mini',
          inputTokens: 1,
          outputTokens: 1,
          inputCost: total,
          outputCost: 0,
          totalCost: total,
        },
      ],
      totalSpend: total,
      version: 2,
    })
  )
}

function renderNavbar() {
  return render(
    <MemoryRouter>
      <Navbar sidebarOpen={false} setSidebarOpen={() => {}} />
    </MemoryRouter>
  )
}

describe('Navbar spend limit warning', () => {
  it('looks and reads as normal while under the limit', () => {
    seedSpend(0.5)
    localStorage.setItem('oa_session_spend_limit', '2')
    renderNavbar()

    expect(screen.getByRole('button', { name: 'Session spend' })).toBeInTheDocument()
    expect(screen.queryByText('Over limit')).not.toBeInTheDocument()
    expect(screen.queryByRole('status', { name: /limit/ })).not.toBeInTheDocument()
  })

  it('shows a visible, announced warning once the limit is reached', () => {
    seedSpend(2.5)
    localStorage.setItem('oa_session_spend_limit', '2')
    renderNavbar()

    const toggle = screen.getByRole('button', { name: 'Session spend, limit of $2.00 reached' })
    expect(toggle).toHaveTextContent('Over limit')
    expect(screen.getByText(/has reached your limit of \$2\.00/)).toBeInTheDocument()

    fireEvent.click(toggle)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Over your spending limit: $2.50 spent of $2.00.'
    )
  })

  it('shows the control before anything is spent once a limit exists, and edits it from the popup', () => {
    localStorage.setItem('oa_session_spend_limit', '2')
    renderNavbar()

    fireEvent.click(screen.getByRole('button', { name: 'Session spend' }))
    fireEvent.change(screen.getByLabelText('Session spend limit (USD)'), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update limit' }))
    expect(JSON.parse(localStorage.getItem('oa_session_spend_limit'))).toBe(9)

    fireEvent.click(screen.getByRole('button', { name: 'Remove limit' }))
    expect(localStorage.getItem('oa_session_spend_limit')).toBeNull()
  })

  it('stays absent with no spend and no limit', () => {
    renderNavbar()
    expect(screen.queryByRole('button', { name: /Session spend/ })).not.toBeInTheDocument()
  })

  it('raises the warning in the navbar when a run elsewhere crosses the limit', () => {
    localStorage.setItem('oa_session_spend_limit', '1')
    seedSpend(0.4)
    function Runner() {
      const { addRun } = useSessionSpend()
      const [n, setN] = useState(0)
      return (
        <button
          onClick={() => {
            addRun({ model: 'm', inputCost: 1, outputCost: 0 })
            setN(n + 1)
          }}
        >
          run
        </button>
      )
    }
    render(
      <MemoryRouter>
        <Navbar sidebarOpen={false} setSidebarOpen={() => {}} />
        <Runner />
      </MemoryRouter>
    )
    expect(screen.queryByText('Over limit')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'run' }))

    expect(screen.getByText('Over limit')).toBeInTheDocument()
  })
})
