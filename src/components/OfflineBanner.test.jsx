import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import OfflineBanner from './OfflineBanner'

describe('OfflineBanner', () => {
  it('renders nothing when steadily online', () => {
    const { container } = render(<OfflineBanner isOnline={true} justReconnected={false} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders accessible offline status and explains network-dependent features', () => {
    render(<OfflineBanner isOnline={false} justReconnected={false} />)

    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('You are offline')
    expect(status).toHaveTextContent(/browse the agent catalog/i)
    expect(status).toHaveTextContent(/require an internet connection/i)
  })

  it('renders reconnection notice when back online', () => {
    render(<OfflineBanner isOnline={true} justReconnected={true} />)

    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(/back online/i)
  })
})
