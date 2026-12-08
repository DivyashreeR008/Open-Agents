import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import MarketplacePage from './MarketplacePage'
import { expectNoA11yViolations } from '../test/a11y'

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({
    agents: [
      {
        id: 'a1',
        name: 'Summarizer',
        description: 'Summarizes text',
        category: 'Research',
        provider: 'openai',
        systemPrompt: 'Summarize.',
        outputType: 'text',
      },
    ],
    loading: false,
    error: null,
  }),
}))

const LISTINGS_KEY = 'oa_marketplace_listings'

const listing = (id, name, readme) => ({
  id,
  name,
  description: `${name} description`,
  tags: [],
  category: 'Research',
  readme,
  author: 'Tester',
  config: {},
  sanitizedFields: [],
  importCount: 0,
  ratingTotal: 0,
  ratingCount: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
})

const renderPage = () =>
  render(
    <MemoryRouter>
      <MarketplacePage />
    </MemoryRouter>
  )

describe('marketplace listing usage notes (readme)', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('shows the readme typed in the publish form on the published listing', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /publish to marketplace/i }))
    const dialog = screen.getByRole('dialog', { name: /publish agent to marketplace/i })
    await user.selectOptions(within(dialog).getByLabelText('Agent to publish'), 'a1')
    await user.type(within(dialog).getByLabelText('Display name'), 'Pack')
    await user.type(within(dialog).getByLabelText('Description'), 'Does things')
    await user.type(within(dialog).getByLabelText('Author'), 'Me')
    await user.type(within(dialog).getByLabelText('README, optional'), 'Paste an article.')
    await user.click(within(dialog).getByRole('button', { name: /^publish$/i }))

    await user.click(screen.getByRole('button', { name: 'Show usage notes for Pack' }))
    expect(screen.getByRole('region', { name: 'Usage notes for Pack' })).toHaveTextContent(
      'Paste an article.'
    )
  })

  it('keeps the readme hidden until asked and reports the toggle state', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([listing('a', 'Alpha', 'Step one')]))
    const user = userEvent.setup()
    renderPage()

    const toggle = screen.getByRole('button', { name: 'Show usage notes for Alpha' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Step one')).not.toBeInTheDocument()

    await user.click(toggle)
    const hide = screen.getByRole('button', { name: 'Hide usage notes for Alpha' })
    expect(hide).toHaveAttribute('aria-expanded', 'true')
    expect(hide).toHaveAttribute('aria-controls', screen.getByText('Step one').id)

    await user.click(hide)
    expect(screen.queryByText('Step one')).not.toBeInTheDocument()
  })

  it('offers the toggle from the keyboard', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([listing('a', 'Alpha', 'Step one')]))
    const user = userEvent.setup()
    renderPage()

    screen.getByRole('button', { name: 'Show usage notes for Alpha' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Step one')).toBeInTheDocument()
    await user.keyboard(' ')
    expect(screen.queryByText('Step one')).not.toBeInTheDocument()
  })

  it('shows no toggle for listings with an empty or whitespace-only readme', () => {
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([listing('a', 'Alpha', ''), listing('b', 'Beta', '   \n  ')])
    )
    renderPage()
    expect(screen.queryByRole('button', { name: /usage notes/i })).not.toBeInTheDocument()
  })

  it('expands one card at a time without touching the others', async () => {
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([listing('a', 'Alpha', 'Alpha notes'), listing('b', 'Beta', 'Beta notes')])
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Show usage notes for Beta' }))
    expect(screen.getByText('Beta notes')).toBeInTheDocument()
    expect(screen.queryByText('Alpha notes')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show usage notes for Alpha' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })

  it('renders markup in a readme as plain text, never as elements', async () => {
    const hostile =
      '<img src=x onerror="window.__pwned = true"> <b>bold</b> [link](javascript:alert(1))'
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([listing('a', 'Alpha', hostile)]))
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Show usage notes for Alpha' }))
    const region = screen.getByRole('region', { name: 'Usage notes for Alpha' })
    expect(region.textContent).toBe(hostile)
    expect(region.querySelector('img, b, a')).toBeNull()
    expect(window.__pwned).toBeUndefined()
  })

  it('keeps line breaks in the notes', async () => {
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([listing('a', 'Alpha', 'Line one\nLine two')])
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Show usage notes for Alpha' }))
    const region = screen.getByRole('region', { name: 'Usage notes for Alpha' })
    expect(region.textContent).toBe('Line one\nLine two')
    expect(region.className).toMatch(/whitespace-pre-wrap/)
  })

  it('has no accessibility violations in the usage notes control, collapsed or expanded', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([listing('a', 'Alpha', 'Step one')]))
    const user = userEvent.setup()
    renderPage()
    // Scoped to the control: the card headings already skip a level on this page,
    // which is outside this change.
    const wrapper = screen.getByRole('button', { name: 'Show usage notes for Alpha' }).parentElement
    await expectNoA11yViolations(wrapper)
    await user.click(screen.getByRole('button', { name: 'Show usage notes for Alpha' }))
    await expectNoA11yViolations(wrapper)
  })
})
