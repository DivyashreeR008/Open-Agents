import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PortfolioPage from './PortfolioPage'

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({ agents: [], catalogSize: 0, loading: false }),
}))

describe('PortfolioPage structure', () => {
  const renderPage = () =>
    render(
      <MemoryRouter>
        <PortfolioPage />
      </MemoryRouter>
    )

  it('has one page heading and leaves navigation to the app shell', () => {
    renderPage()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('still links every category before the agents have loaded', () => {
    renderPage()
    expect(screen.getByRole('link', { name: 'Real Estate' })).toHaveAttribute(
      'href',
      '/agents?category=Real+Estate'
    )
  })
})
