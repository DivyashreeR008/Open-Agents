import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import CollectionAgentPicker from './CollectionAgentPicker'

describe('CollectionAgentPicker canonical collection size', () => {
  it('counts unavailable saved ids toward capacity and explains them', () => {
    render(
      <CollectionAgentPicker
        collection={{ id: 'c1', agentIds: ['a1', 'gone'] }}
        agents={[{ id: 'a1', name: 'Agent One', description: 'Available' }]}
        onAddAgent={vi.fn()}
        onRemoveAgent={vi.fn()}
        maxAgents={2}
      />
    )

    expect(screen.getByText('2 / 2 agents')).toBeInTheDocument()
    expect(screen.getByText(/1 saved ID no longer matches a catalogue agent/)).toBeInTheDocument()
    expect(
      screen.getByText(
        'Collection limit reached. Unchecked agents are disabled until you remove one of the selected agents.'
      )
    ).toBeInTheDocument()
  })
})
