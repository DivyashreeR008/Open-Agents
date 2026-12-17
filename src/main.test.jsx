import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const captured = vi.hoisted(() => ({ element: null }))

vi.mock('react-dom/client', () => {
  const createRoot = () => ({
    render: (element) => {
      captured.element = element
    },
  })
  return { default: { createRoot }, createRoot }
})
vi.mock('react-router-dom', () => ({
  BrowserRouter: ({ children }) => <div>{children}</div>,
}))
vi.mock('./lib/useAgents', () => ({
  AgentsProvider: ({ children }) => <div>{children}</div>,
}))
vi.mock('./App', () => ({ default: () => <div>App content</div> }))
vi.mock('./components/UpdateNotification', () => ({
  default: () => <aside aria-label="Update notice">Update notice</aside>,
}))
vi.mock('./index.css', () => ({}))

import './main.jsx'

describe('application bootstrap', () => {
  it('shows a usable app on the first render, with no intro in front of it', () => {
    render(captured.element)

    const app = screen.getByText('App content')
    expect(app.closest('[inert], [aria-hidden="true"], [aria-busy="true"]')).toBeNull()
    expect(screen.getByLabelText('Update notice')).toBeInTheDocument()
  })
})
