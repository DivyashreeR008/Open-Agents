import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { expectNoA11yViolations } from '../test/a11y'
import { readStoredList, readStoredMap } from '../test/storageTestHelpers'
import MarketplacePage from './MarketplacePage'

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents: [], loading: false }) }))

const LISTINGS_KEY = 'oa_marketplace_listings'
const REPORTS_KEY = 'oa_marketplace_reports'

const seedListing = (overrides = {}) => ({
  id: 'mkt_seed',
  name: 'CSV Summarizer',
  description: 'Summarizes uploaded CSV files.',
  tags: ['csv'],
  category: 'Data Processing',
  readme: '',
  author: 'Imposter',
  config: { provider: 'openai' },
  sanitizedFields: [],
  importCount: 2,
  ratingTotal: 0,
  ratingCount: 0,
  reportCount: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

function renderPage() {
  return render(
    <MemoryRouter>
      <MarketplacePage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('MarketplacePage listing reporting', () => {
  it('opens the report dialog, manages focus, and passes axe accessibility checks', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderPage()

    const reportButton = screen.getByRole('button', { name: 'Report CSV Summarizer' })
    await user.click(reportButton)

    const dialog = screen.getByRole('dialog', { name: 'Report listing' })
    expect(dialog).toContainElement(document.activeElement)
    await expectNoA11yViolations(dialog)

    fireEvent.keyDown(document.activeElement, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(reportButton).toHaveFocus()
  })

  it('requires choosing a reason and requires details when Other concern is chosen', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Report CSV Summarizer' }))
    const dialog = screen.getByRole('dialog', { name: 'Report listing' })
    const submit = within(dialog).getByRole('button', { name: 'Submit report' })
    expect(submit).toBeDisabled()

    await user.click(within(dialog).getByLabelText(/Other concern/i))
    expect(submit).toBeDisabled()

    await user.type(within(dialog).getByLabelText(/Additional details/i), 'Broken schema fields')
    expect(submit).toBeEnabled()
  })

  it('submits a report with acknowledgment and prevents repeat reports from multiplying', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Report CSV Summarizer' }))
    const dialog = screen.getByRole('dialog', { name: 'Report listing' })

    await user.click(within(dialog).getByLabelText(/Misleading description or config mismatch/i))
    await user.type(
      within(dialog).getByLabelText(/Additional details/i),
      'Prompt actually generates poems instead of CSV summaries.'
    )
    await user.click(within(dialog).getByRole('button', { name: 'Submit report' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Report submitted for "CSV Summarizer" (Misleading description or config mismatch).'
    )
    expect(screen.getByText('1 report')).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Reported CSV Summarizer: Misleading description or config mismatch',
      })
    ).toBeInTheDocument()

    const storedReports = readStoredMap(REPORTS_KEY)
    expect(storedReports.mkt_seed).toMatchObject({
      listingId: 'mkt_seed',
      reason: 'misleading',
      details: 'Prompt actually generates poems instead of CSV summaries.',
    })
    expect(readStoredList(LISTINGS_KEY)[0].reportCount).toBe(1)

    await user.click(
      screen.getByRole('button', {
        name: 'Reported CSV Summarizer: Misleading description or config mismatch',
      })
    )
    const recordedDialog = screen.getByRole('dialog', { name: 'Report recorded' })
    expect(
      within(recordedDialog).getByText(/Repeat reports from the same browser are not counted again/)
    ).toBeInTheDocument()
    expect(within(recordedDialog).queryByRole('button', { name: 'Submit report' })).toBeNull()
    await expectNoA11yViolations(recordedDialog)
    expect(readStoredList(LISTINGS_KEY)[0].reportCount).toBe(1)
  })

  it('keeps the report dialog open and shows an alert when storage refuses the write', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Report CSV Summarizer' }))
    const dialog = screen.getByRole('dialog', { name: 'Report listing' })
    await user.click(within(dialog).getByLabelText(/Borrowed or misleading author name/i))

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    await user.click(within(dialog).getByRole('button', { name: 'Submit report' }))

    expect(screen.getByRole('dialog', { name: 'Report listing' })).toBeInTheDocument()
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/browser storage is unavailable/i)
  })
})
