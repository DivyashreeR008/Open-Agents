import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ReportListingModal from './ReportListingModal'

describe('ReportListingModal', () => {
  const listing = {
    id: 'listing-1',
    name: 'Test Listing',
  }

  it('renders the report form for a listing with no existing report', () => {
    render(<ReportListingModal listing={listing} onClose={vi.fn()} onSubmit={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Report listing' })).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Submit report' })).toBeInTheDocument()
  })

  it('shows an error when submitted without selecting a reason', () => {
    render(<ReportListingModal listing={listing} onClose={vi.fn()} onSubmit={vi.fn()} />)

    const form = screen
      .getByRole('button', {
        name: 'Submit report',
      })
      .closest('form')

    fireEvent.submit(form)

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a reason for your report.')
  })

  it('requires additional details when Other concern is selected', () => {
    const onSubmit = vi.fn()

    render(<ReportListingModal listing={listing} onClose={vi.fn()} onSubmit={onSubmit} />)

    fireEvent.click(screen.getByRole('radio', { name: /Other concern/i }))

    const details = screen.getByRole('textbox', {
      name: /Additional details/i,
    })

    expect(details).toBeRequired()

    fireEvent.submit(details.closest('form'))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please add a short note describing your concern.'
    )

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('calls onSubmit with the selected reason and details on successful submission', () => {
    const onSubmit = vi.fn().mockReturnValue({ ok: true })

    render(<ReportListingModal listing={listing} onClose={vi.fn()} onSubmit={onSubmit} />)

    fireEvent.click(
      screen.getByRole('radio', {
        name: /Broken or fails on import/i,
      })
    )

    fireEvent.change(
      screen.getByRole('textbox', {
        name: /Additional details/i,
      }),
      {
        target: { value: 'The listing fails during import.' },
      }
    )

    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith({
      reason: 'broken',
      details: 'The listing fails during import.',
    })
  })

  it('displays the returned error when submission fails', () => {
    const onSubmit = vi.fn().mockReturnValue({
      ok: false,
      error: 'Something went wrong. Please try again.',
    })

    render(<ReportListingModal listing={listing} onClose={vi.fn()} onSubmit={onSubmit} />)

    fireEvent.click(
      screen.getByRole('radio', {
        name: /Misleading description or config mismatch/i,
      })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
  })

  it('shows the existing report reason and reported date', () => {
    render(
      <ReportListingModal
        listing={listing}
        existingReport={{
          reason: 'broken',
          details: 'Import fails.',
          reportedAt: '2026-12-25T10:00:00.000Z',
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { name: 'Report recorded' })).toBeInTheDocument()

    expect(screen.getByText(/Reason: Broken or fails on import/)).toBeInTheDocument()

    expect(screen.getByText('Reported on Dec 25, 2026')).toBeInTheDocument()
  })

  it('does not show the report form when an existing report is present', () => {
    render(
      <ReportListingModal
        listing={listing}
        existingReport={{
          reason: 'spam',
          details: '',
          reportedAt: '2026-12-25T10:00:00.000Z',
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: 'Submit report' })).not.toBeInTheDocument()

    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })

  it('calls onClose when the Close button is clicked', () => {
    const onClose = vi.fn()

    render(<ReportListingModal listing={listing} onClose={onClose} onSubmit={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('calls onClose when the Cancel button is clicked', () => {
    const onClose = vi.fn()

    render(<ReportListingModal listing={listing} onClose={onClose} onSubmit={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
