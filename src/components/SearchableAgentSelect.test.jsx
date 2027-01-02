import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SearchableAgentSelect, { rankAgents } from './SearchableAgentSelect'
import { expectNoA11yViolations } from '../test/a11y'

const sampleAgents = [
  {
    id: 'desc-hit',
    name: 'Note Helper',
    description: 'Includes alpha analytics in summary',
    category: 'Productivity',
  },
  {
    id: 'cat-hit',
    name: 'Budget Tracker',
    description: 'Tracks spending',
    category: 'Alpha Ops',
  },
  {
    id: 'sub-hit',
    name: 'Super Alpha Writer',
    description: 'Writes essays',
    category: 'Content',
  },
  {
    id: 'prefix-hit',
    name: 'Alpha Planner',
    description: 'Plans schedules',
    category: 'Productivity',
  },
  {
    id: 'exact-hit',
    name: 'Alpha',
    description: 'Exact name agent',
    category: 'General',
  },
  {
    id: 'alpha-id-only',
    name: 'Formatter',
    description: 'Formats markdown documents',
    category: 'Engineering',
  },
]

function ControlledSelect(props) {
  const [value, setValue] = useState(props.initialValue ?? '')
  return (
    <div>
      <label htmlFor={props.id || 'agent-select'}>Agent</label>
      <SearchableAgentSelect
        agents={sampleAgents}
        value={value}
        onChange={setValue}
        id={props.id || 'agent-select'}
        label="Agent to publish"
        {...props}
      />
    </div>
  )
}

describe('rankAgents', () => {
  it('orders exact, prefix, substring, category, description, and ID matches by relevance', () => {
    const ranked = rankAgents(sampleAgents, 'alpha')
    expect(ranked.map((agent) => agent.id)).toEqual([
      'exact-hit',
      'prefix-hit',
      'sub-hit',
      'cat-hit',
      'desc-hit',
      'alpha-id-only',
    ])
  })

  it('matches case-insensitively and returns the original list for blank queries', () => {
    expect(rankAgents(sampleAgents, '  ')).toBe(sampleAgents)
    expect(rankAgents(sampleAgents, 'ALPHA-ID-ONLY').map((a) => a.id)).toEqual(['alpha-id-only'])
  })
})

describe('SearchableAgentSelect', () => {
  it('searches by name, category, description, and ID and displays rich option details', async () => {
    const user = userEvent.setup()
    render(<ControlledSelect />)
    const combobox = screen.getByRole('combobox', { name: 'Agent to publish' })

    await user.type(combobox, 'alpha')
    const listbox = screen.getByRole('listbox', { name: 'Agent to publish' })
    const options = within(listbox).getAllByRole('option')
    expect(options).toHaveLength(6)
    expect(options[0]).toHaveTextContent('Alpha')
    expect(options[0]).toHaveTextContent('General')
    expect(options[0]).toHaveTextContent('Exact name agent')
    expect(options[1]).toHaveTextContent('Alpha Planner')
    expect(options[2]).toHaveTextContent('Super Alpha Writer')
    expect(options[3]).toHaveTextContent('Budget Tracker')
    expect(options[4]).toHaveTextContent('Note Helper')
    expect(options[5]).toHaveTextContent('Formatter')

    await user.clear(combobox)
    await user.type(combobox, 'markdown')
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1)
    expect(within(screen.getByRole('listbox')).getByRole('option')).toHaveTextContent('Formatter')

    await user.clear(combobox)
    await user.type(combobox, 'alpha-id-only')
    expect(within(screen.getByRole('listbox')).getByRole('option')).toHaveTextContent('Formatter')
  })

  it('shows an empty state and allows clearing the search query', async () => {
    const user = userEvent.setup()
    render(<ControlledSelect />)
    const combobox = screen.getByRole('combobox', { name: 'Agent to publish' })

    await user.type(combobox, 'nonexistent-xyz')
    const listbox = screen.getByRole('listbox', { name: 'Agent to publish' })
    expect(within(listbox).getByText('No matching agents')).toBeInTheDocument()

    await user.click(within(listbox).getByRole('button', { name: 'Clear search' }))
    expect(combobox).toHaveValue('')
    expect(within(listbox).getAllByRole('option')).toHaveLength(6)
    expect(combobox).toHaveFocus()

    await user.type(combobox, 'budget')
    await user.click(screen.getByRole('button', { name: 'Clear agent search' }))
    expect(combobox).toHaveValue('')
  })

  it('selects an agent, keeps the summary visible while filtering, and clears selection', async () => {
    const user = userEvent.setup()
    render(<ControlledSelect />)
    const combobox = screen.getByRole('combobox', { name: 'Agent to publish' })

    await user.click(combobox)
    await user.click(screen.getByRole('option', { name: /Alpha Planner/i }))

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    const summary = document.querySelector('[data-selected-agent="prefix-hit"]')
    expect(summary).toHaveTextContent('Alpha Planner')
    expect(summary).toHaveTextContent('Productivity')

    // Reopen and filter out the selected agent — summary stays visible
    await user.type(combobox, 'zzz')
    expect(screen.getByRole('listbox')).toHaveTextContent('No matching agents')
    expect(document.querySelector('[data-selected-agent="prefix-hit"]')).toHaveTextContent(
      'Alpha Planner'
    )

    await user.click(screen.getByRole('button', { name: 'Clear selected agent Alpha Planner' }))
    expect(document.querySelector('[data-selected-agent]')).toBeNull()
    expect(combobox).toHaveFocus()
  })

  it('disambiguates agents with duplicate names by showing their IDs', async () => {
    const user = userEvent.setup()
    const dupes = [
      { id: 'dup-1', name: 'Helper', description: 'First helper', category: 'Docs' },
      { id: 'dup-2', name: 'Helper', description: 'Second helper', category: 'Code' },
    ]
    render(<ControlledSelect agents={dupes} />)
    await user.click(screen.getByRole('combobox', { name: 'Agent to publish' }))

    const options = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(options[0]).toHaveTextContent('ID: dup-1')
    expect(options[1]).toHaveTextContent('ID: dup-2')
  })

  it('supports ArrowDown, ArrowUp, Home, End, and Enter keyboard navigation', async () => {
    const user = userEvent.setup()
    render(<ControlledSelect />)
    const combobox = screen.getByRole('combobox', { name: 'Agent to publish' })
    combobox.focus()

    await user.keyboard('{ArrowDown}')
    expect(combobox).toHaveAttribute('aria-expanded', 'true')
    expect(combobox).toHaveAttribute('aria-activedescendant', 'agent-select-option-0')

    await user.keyboard('{ArrowDown}')
    expect(combobox).toHaveAttribute('aria-activedescendant', 'agent-select-option-1')

    await user.keyboard('{End}')
    expect(combobox).toHaveAttribute('aria-activedescendant', 'agent-select-option-5')

    await user.keyboard('{Home}')
    expect(combobox).toHaveAttribute('aria-activedescendant', 'agent-select-option-0')

    await user.keyboard('{ArrowUp}')
    expect(combobox).toHaveAttribute('aria-activedescendant', 'agent-select-option-5')

    await user.keyboard('{Enter}')
    expect(combobox).toHaveAttribute('aria-expanded', 'false')
    expect(document.querySelector('[data-selected-agent="alpha-id-only"]')).toHaveTextContent(
      'Formatter'
    )
  })

  it('intercepts Escape in capture phase before window bubble handlers', async () => {
    const user = userEvent.setup()
    const windowEscape = vi.fn()
    const onWindowKey = (event) => {
      if (event.key === 'Escape') windowEscape()
    }
    window.addEventListener('keydown', onWindowKey)

    try {
      render(<ControlledSelect />)
      const combobox = screen.getByRole('combobox', { name: 'Agent to publish' })
      await user.click(combobox)
      expect(screen.getByRole('listbox')).toBeInTheDocument()

      fireEvent.keyDown(combobox, { key: 'Escape' })
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(windowEscape).not.toHaveBeenCalled()
      expect(combobox).toHaveFocus()

      // When closed, Escape bubbles normally to the window listener
      fireEvent.keyDown(combobox, { key: 'Escape' })
      expect(windowEscape).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('keydown', onWindowKey)
    }
  })

  it('paginates large agent lists in pages of 24 with Show more', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 30 }, (_, index) => ({
      id: `agent-${index + 1}`,
      name: `Agent ${String(index + 1).padStart(2, '0')}`,
      description: 'Desc',
      category: 'Test',
    }))
    render(<ControlledSelect agents={many} />)
    await user.click(screen.getByRole('combobox', { name: 'Agent to publish' }))

    expect(screen.getByText('24 of 30 shown')).toBeInTheDocument()
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(24)

    await user.click(screen.getByRole('button', { name: 'Show 6 more' }))
    expect(screen.getByText('30 of 30 shown')).toBeInTheDocument()
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(30)
  })

  it('tracks required validity against selection and scopes aria-live to the result count', async () => {
    const user = userEvent.setup()
    render(<ControlledSelect required />)
    const combobox = screen.getByRole('combobox', { name: 'Agent to publish' })

    expect(combobox).toBeRequired()
    expect(combobox).toBeInvalid()

    await user.click(combobox)
    const count = screen.getByText('6 of 6 shown')
    expect(count).toHaveAttribute('aria-live', 'polite')
    expect(count).toHaveAttribute('aria-atomic', 'true')
    expect(count.parentElement).not.toHaveAttribute('aria-live')

    await user.click(screen.getByRole('option', { name: /Alpha Planner/i }))
    expect(combobox).not.toHaveAttribute('required')
    expect(combobox).toBeValid()
    expect(combobox).toHaveAttribute('aria-required', 'true')
  })

  it('passes axe accessibility checks when open', async () => {
    const user = userEvent.setup()
    const { container } = render(<ControlledSelect initialValue="exact-hit" />)
    await user.click(screen.getByRole('combobox', { name: 'Agent to publish' }))
    await expectNoA11yViolations(container)
  })
})
