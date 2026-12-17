import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CATEGORIES } from '../../agents/categories'
import CategoryDirectory from './CategoryDirectory'

const renderWith = (agents) =>
  render(
    <MemoryRouter>
      <CategoryDirectory agents={agents} />
    </MemoryRouter>
  )

describe('CategoryDirectory', () => {
  it('gives every category a photo tile, plus one tile for the whole catalogue', () => {
    const { container } = renderWith([])
    expect(screen.getAllByRole('link')).toHaveLength(CATEGORIES.length + 1)
    expect(container.querySelectorAll('img')).toHaveLength(CATEGORIES.length)
    expect(screen.getByRole('link', { name: 'Browse all agents' })).toHaveAttribute(
      'href',
      '/agents'
    )
  })

  it('links to the filtered catalogue and still works for a category with no photo', () => {
    const { container } = renderWith([{ id: 'a', category: 'Brand New' }])
    expect(screen.getByRole('link', { name: 'Brand New, 1 agent' })).toHaveAttribute(
      'href',
      '/agents?category=Brand+New'
    )
    expect(container.querySelector('img')).toBeNull()
  })
})
