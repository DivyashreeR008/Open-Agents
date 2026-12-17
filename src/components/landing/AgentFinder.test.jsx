import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { expectNoA11yViolations } from '../../test/a11y'
import AgentFinder from './AgentFinder'

const agents = [
  { id: 'sql', name: 'SQL Helper', description: 'Writes queries', category: 'Engineering' },
  {
    id: 'review',
    name: 'Code Reviewer',
    description: 'Reviews a diff',
    category: 'Engineering',
    provider: 'openai',
  },
  { id: 'invoice', name: 'Invoice Writer', description: 'Bills clients', category: 'Finance' },
]

function Where() {
  const { pathname, search } = useLocation()
  return <div data-testid="where">{pathname + search}</div>
}

function renderFinder(props = {}) {
  return render(
    <MemoryRouter>
      <AgentFinder agents={agents} loading={false} error={null} catalogSize={3} {...props} />
      <Where />
    </MemoryRouter>
  )
}

const search = () => screen.getByRole('textbox', { name: /Search agents/ })
const rows = () => within(screen.getByRole('list', { name: 'Agents' })).getAllByRole('link')

describe('AgentFinder', () => {
  it('previews one agent per category, each linking to its page', () => {
    renderFinder()
    expect(rows()).toHaveLength(2)
    expect(screen.getByRole('link', { name: /Invoice Writer/ })).toHaveAttribute(
      'href',
      '/agent/invoice'
    )
  })

  it('narrows by text, category and provider, and hands them to the catalogue', () => {
    renderFinder()
    fireEvent.change(search(), { target: { value: 'review' } })
    fireEvent.change(screen.getByLabelText('Filter by category'), {
      target: { value: 'Engineering' },
    })
    fireEvent.change(screen.getByLabelText('Filter by provider'), { target: { value: 'openai' } })

    expect(rows()).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('1 agent matches')
    expect(screen.getByRole('link', { name: 'See this match in the catalogue' })).toHaveAttribute(
      'href',
      '/agents?q=review&category=Engineering&provider=openai'
    )

    fireEvent.submit(screen.getByRole('search'))
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/agents?q=review&category=Engineering&provider=openai'
    )
  })

  it('explains an empty result and recovers with one action', () => {
    renderFinder()
    fireEvent.change(search(), { target: { value: 'zzz' } })
    expect(screen.getByText('Nothing matches “zzz”')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(search()).toHaveValue('')
    expect(rows()).toHaveLength(2)
  })

  it('offers a retry when the catalogue fails to load', () => {
    const onRetry = vi.fn()
    renderFinder({ agents: [], error: new Error('offline'), onRetry })
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading agents' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('has no accessibility violations', async () => {
    const { container } = renderFinder()
    await expectNoA11yViolations(container)
  })
})
