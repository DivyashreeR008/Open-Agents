import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const rateAgent = vi.fn()
vi.mock('../lib/useAgentRatings.js', () => ({
  useAgentRatings: () => ({ rateAgent }),
}))

import RunRating from './RunRating'

describe('RunRating without an agent id', () => {
  it('disables rating controls and does not record an anonymous rating', () => {
    render(<RunRating agentId="" />)

    const good = screen.getByTitle('Good output')
    expect(good).toBeDisabled()
    expect(screen.getByTitle('Bad output')).toBeDisabled()

    fireEvent.click(good)

    expect(rateAgent).not.toHaveBeenCalled()
    expect(screen.queryByText('Thank you for your feedback!')).not.toBeInTheDocument()
  })
})
