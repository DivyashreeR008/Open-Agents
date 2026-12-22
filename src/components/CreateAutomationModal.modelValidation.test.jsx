import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const agents = [
  {
    id: 'agent-a',
    name: 'Research Agent',
    category: 'Research',
    provider: 'openai',
    systemPrompt: 'Research.',
    inputs: [],
  },
]

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents }) }))
vi.mock('../lib/useApiKey', () => ({ useApiKey: () => ({ apiKey: '' }) }))

import CreateAutomationModal from './CreateAutomationModal'

beforeEach(() => {
  localStorage.clear()
})

describe('CreateAutomationModal saved model validation', () => {
  it('shows an unsupported saved model and enables saving once a known model is chosen', () => {
    render(
      <CreateAutomationModal
        isOpen
        onClose={vi.fn()}
        initialData={{
          id: 'auto_legacy',
          agentId: 'agent-a',
          name: 'Legacy job',
          schedule: 'daily',
          provider: 'openai',
          model: 'gpt-retired',
          hasKey: true,
          inputs: {},
          emailNotification: false,
        }}
      />
    )

    const model = screen.getByLabelText('Model')
    expect(model).toHaveValue('gpt-retired')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The selected model "gpt-retired" is not supported by OpenAI.'
    )
    const save = screen.getByRole('button', { name: /Save Changes/i })
    expect(save).toBeDisabled()

    fireEvent.change(model, { target: { value: 'gpt-4o-mini' } })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(save).toBeEnabled()
  })
})
