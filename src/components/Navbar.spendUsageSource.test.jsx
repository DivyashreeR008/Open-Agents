import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Navbar from './Navbar'

// The spend popup must say when its numbers include estimated token counts (#35).
const run = (overrides) => ({
  model: 'gpt-4o-mini',
  inputTokens: 100,
  outputTokens: 50,
  inputCost: 0.01,
  outputCost: 0.02,
  totalCost: 0.03,
  ...overrides,
})

function openPopup(runs) {
  localStorage.setItem('oa_session_spend', JSON.stringify({ runs, totalSpend: 0.06 }))
  render(
    <MemoryRouter initialEntries={['/']}>
      <Navbar sidebarOpen={false} setSidebarOpen={() => {}} />
    </MemoryRouter>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Session spend' }))
  return screen.getByRole('dialog', { name: 'Session spend details' })
}

beforeEach(() => {
  localStorage.clear()
})

describe('Navbar spend popup usage source', () => {
  it('says how many runs use estimated token counts', () => {
    const popup = openPopup([run({ usageSource: 'reported' }), run({ usageSource: 'estimated' })])
    expect(popup).toHaveTextContent('1 of 2 runs use estimated token counts')
  })

  it('adds no note when every run uses reported counts', () => {
    const popup = openPopup([run({ usageSource: 'reported' }), run({ usageSource: 'reported' })])
    expect(popup).not.toHaveTextContent(/estimated token counts|are estimates/)
  })
})
