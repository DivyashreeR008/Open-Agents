import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({ useAgents: vi.fn() }))

vi.mock('../lib/useAgents', () => ({ useAgents: mocks.useAgents }))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))

import PortfolioPage from './PortfolioPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <PortfolioPage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useAgents.mockReturnValue({ agents: [], catalogSize: 872 })
})

describe('PortfolioPage routes into the workspace', () => {
  it('offers the catalogue first, from the hero and from the finder', () => {
    renderPage()
    expect(screen.getByRole('link', { name: 'Browse agents' })).toHaveAttribute('href', '/agents')
    expect(screen.getByRole('link', { name: 'See all 872 agents' })).toHaveAttribute(
      'href',
      '/agents'
    )
  })

  it('uses the loaded agent count once the catalogue has entries', () => {
    mocks.useAgents.mockReturnValue({
      agents: [
        { id: 'a', name: 'A', category: 'Design' },
        { id: 'b', name: 'B', category: 'Sales' },
      ],
      catalogSize: 872,
    })
    renderPage()
    expect(screen.getByRole('link', { name: 'See all 2 agents' })).toBeInTheDocument()
    expect(screen.getByText(/^2 ready-made agents/)).toBeInTheDocument()
  })

  it('lists each workspace tool with its route', () => {
    renderPage()
    const tools = screen.getByRole('region', { name: 'When one agent is not enough' })
    for (const [name, href] of [
      ['Workflows', '/workflows'],
      ['Model comparison', '/battle'],
      ['Automations', '/automations'],
      ['Analytics', '/analytics'],
    ]) {
      expect(within(tools).getByRole('link', { name: new RegExp(`^${name}`) })).toHaveAttribute(
        'href',
        href
      )
    }
  })
})
