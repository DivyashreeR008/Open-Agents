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

const renderPage = () =>
  render(
    <MemoryRouter>
      <MarketplacePage />
    </MemoryRouter>
  )

const seedListing = (overrides = {}) => ({
  id: 'mkt_seed',
  name: 'Seed Agent',
  description: 'A seeded listing',
  tags: [],
  category: 'Research',
  readme: '',
  author: 'Tester',
  config: {},
  sanitizedFields: [],
  importCount: 2,
  ratingTotal: 4,
  ratingCount: 1,
  publishedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('MarketplacePage states that listings are local to this device', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('says where listings live and who can see them, and never promises community reach', () => {
    const { container } = renderPage()

    const notice = document.getElementById('marketplace-local-notice')
    expect(notice).toHaveTextContent(/saved in this browser on this device only/i)
    expect(notice).toHaveTextContent(/other people cannot see what you publish/i)
    expect(container.textContent).not.toMatch(/community/i)
    expect(container.textContent).not.toMatch(/first to publish/i)
  })

  it('words the empty state as a personal shelf rather than a community market', () => {
    renderPage()
    expect(screen.getByText('Nothing has been published on this device yet.')).toBeInTheDocument()
    expect(screen.getByText(/stays in this browser and is not shared/i)).toBeInTheDocument()
  })

  it('names the import counter as a count on this device', () => {
    localStorage.setItem('oa_marketplace_listings', JSON.stringify([seedListing()]))
    renderPage()
    expect(screen.getByText('2 imports on this device')).toBeInTheDocument()
  })

  it('qualifies the rating summary as saved on this device', () => {
    localStorage.setItem('oa_marketplace_listings', JSON.stringify([seedListing()]))
    renderPage()
    expect(
      screen.getByRole('radiogroup', {
        name: /Average 4\.0 from 1 rating\. Saved on this device only\./,
      })
    ).toBeInTheDocument()
  })

  it('warns inside the publish dialog and confirms with a non-community message', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /publish to marketplace/i }))
    const dialog = screen.getByRole('dialog', { name: /publish agent to marketplace/i })

    expect(within(dialog).getByText(/saves this listing in this browser only/i)).toBeInTheDocument()
    const publish = within(dialog).getByRole('button', { name: /^publish$/i })

    await user.selectOptions(within(dialog).getByLabelText('Agent to publish'), 'a1')
    await user.type(within(dialog).getByLabelText('Display name'), 'Pack')
    await user.type(within(dialog).getByLabelText('Description'), 'Does things')
    await user.type(within(dialog).getByLabelText('Author'), 'Me')
    await user.click(publish)

    expect(
      screen.getByText('Saved "Pack" to this browser. It is not shared with anyone else.')
    ).toBeInTheDocument()
  })

  it('has no accessibility violations with the local-only notice', async () => {
    const { container } = renderPage()
    await expectNoA11yViolations(container)
  })
})
