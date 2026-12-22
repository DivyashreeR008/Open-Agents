import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const streamAgent = vi.hoisted(() => vi.fn())
vi.mock('../lib/llmAdapter', () => ({ streamAgent }))
vi.mock('./ApiKeyBar', () => ({
  default: ({ setApiKey, setModel }) => (
    <div>
      <button type="button" onClick={() => setApiKey('sk-test')}>
        Set test key
      </button>
      <button type="button" onClick={() => setModel('future-model')}>
        Choose future model
      </button>
      <button type="button" onClick={() => setModel('gpt-4o')}>
        Choose supported model
      </button>
    </div>
  ),
}))
vi.mock('./ApiKeyInfo', () => ({ default: () => null }))
vi.mock('./OutputRenderer', () => ({ default: ({ content }) => <div>{content}</div> }))
vi.mock('./VoiceInput', () => ({ default: () => null }))
vi.mock('./RunRating', () => ({ default: () => null }))
vi.mock('./SuggestedChainPills', () => ({ default: () => null }))
vi.mock('./CostEstimator', () => ({ default: () => null }))
vi.mock('./TokenCounter', () => ({ default: () => null }))
vi.mock('./BatchModeRunner', () => ({ default: () => null }))
vi.mock('./AgentPreviewPanel', () => ({ default: () => null }))
vi.mock('./PromptHistoryPanel', () => ({ default: () => null }))
vi.mock('./ScheduleAgentModal', () => ({ default: () => null }))

import AgentRunner from './AgentRunner'

const agent = {
  id: 'model-validation-agent',
  name: 'Model Validation Agent',
  description: 'Tests rejection of unknown explicit models',
  category: 'Test',
  provider: 'openai',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'Test.',
  inputs: [{ id: 'text', label: 'Text', type: 'textarea', required: true }],
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  streamAgent.mockReset()
})

describe('AgentRunner explicit model validation', () => {
  it('shows guidance and blocks the run for an unknown selection', () => {
    render(
      <MemoryRouter>
        <AgentRunner agent={agent} />
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Set test key' }))
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Choose future model' }))

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('The selected model "future-model" is not supported by OpenAI.')
    expect(alert).toHaveTextContent('src/lib/resolveAgentModel.js')

    const run = screen.getByRole('button', { name: /run agent/i })
    expect(run).toBeDisabled()
    expect(run).toHaveAttribute('aria-describedby', 'model-selection-error')
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true })
    expect(streamAgent).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Choose supported model' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(run).toBeEnabled()
  })
})
