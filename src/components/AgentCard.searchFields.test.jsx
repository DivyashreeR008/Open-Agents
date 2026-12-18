import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => ({ isFavorite: () => false, toggleFavorite: vi.fn() }),
}))

import AgentCard from './AgentCard'

const agent = {
  id: 'reader-1',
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

function renderCard(searchQuery) {
  return render(
    <MemoryRouter>
      <AgentCard agent={agent} variant="row" searchQuery={searchQuery} />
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
  })

  it('reports example input matches', () => {
    renderCard('redactions')
    expect(matchDescriptionFor('redactions')).toBe('Matches search "redactions" in example inputs.')
  })

  it('reports instruction matches alongside other fields in order', () => {
    renderCard('dossier')
    expect(matchDescriptionFor('dossier')).toBe(
      'Matches search "dossier" in name, example inputs, and instructions.'
    )
  })

  it('reports a placeholder mention as an input field match', () => {
    renderCard('audit events')
    expect(matchDescriptionFor('audit events')).toBe(
      'Matches search "audit events" in input fields.'
    )
  })
})
