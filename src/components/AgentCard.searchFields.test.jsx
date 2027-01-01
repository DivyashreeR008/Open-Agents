import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => ({ isFavorite: () => false, toggleFavorite: vi.fn() }),
}))

import AgentCard from './AgentCard'

const agent = {
  id: 'item-1',
  name: 'Dossier Reader',
  description: 'Reviews submitted material.',
  category: 'Operations',
  provider: 'openai',
  icon: 'Bot',
  inputs: [
    {
      id: 'payload',
      label: 'Payload logs',
      placeholder: 'Paste audit events',
      type: 'textarea',
    },
  ],
  exampleInputs: { payload: 'A sample dossier with redactions.' },
  systemPrompt: 'Follow the dossier rubric when grading.',
}

function renderCard(searchQuery, props = {}) {
  return render(
    <MemoryRouter>
      <AgentCard agent={agent} variant="row" searchQuery={searchQuery} {...props} />
    </MemoryRouter>
  )
}

function matchDescriptionFor(searchQuery) {
  const link = screen.getByRole('link', { name: /Dossier Reader/ })
  const descriptionId = link.getAttribute('aria-describedby')
  return document.getElementById(descriptionId).textContent
}

describe('AgentCard descriptive search matches', () => {
  it('reports input field label and placeholder matches', () => {
    renderCard('payload logs')
    expect(matchDescriptionFor('payload logs')).toBe(
      'Matches search "payload logs" in input fields.'
    )
    expect(screen.getByText('Matched by input fields')).toBeInTheDocument()
  })

  it('reports example input matches', () => {
    renderCard('redactions')
    expect(matchDescriptionFor('redactions')).toBe('Matches search "redactions" in example inputs.')
    expect(screen.getByText('Matched by example inputs')).toBeInTheDocument()
  })

  it('reports instruction matches alongside other fields in order', () => {
    renderCard('dossier')
    expect(matchDescriptionFor('dossier')).toBe(
      'Matches search "dossier" in name, example inputs, and instructions.'
    )
    expect(screen.getByText('Matched by example inputs and instructions')).toBeInTheDocument()
  })

  it('reports a placeholder mention as an input field match', () => {
    renderCard('audit events')
    expect(matchDescriptionFor('audit events')).toBe(
      'Matches search "audit events" in input fields.'
    )
  })

  it('hides the visual match indicator when only the name matches', () => {
    renderCard('reader')
    expect(matchDescriptionFor('reader')).toBe('Matches search "reader" in name.')
    expect(screen.queryByText(/Matched by/i)).not.toBeInTheDocument()
  })

  it('shows visual match indicator in grid variant for non-name matches', () => {
    renderCard('submitted', { variant: 'grid' })
    expect(matchDescriptionFor('submitted')).toBe('Matches search "submitted" in description.')
    expect(screen.getByText('Matched by description')).toBeInTheDocument()
  })

  it('uses precomputed matchedFields when provided', () => {
    renderCard('compliance', { matchedFields: ['tags', 'category'] })
    expect(matchDescriptionFor('compliance')).toBe(
      'Matches search "compliance" in tags and category.'
    )
    expect(screen.getByText('Matched by tags and category')).toBeInTheDocument()
  })
})
