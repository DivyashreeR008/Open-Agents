import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./ApiKeyBar', () => ({ default: () => null }))
vi.mock('./ApiKeyInfo', () => ({ default: () => null }))
vi.mock('./OutputRenderer', () => ({ default: ({ content }) => <div>{content}</div> }))
vi.mock('./VoiceInput', () => ({ default: () => null }))
vi.mock('./RunRating', () => ({ default: () => null }))
vi.mock('./SuggestedChainPills', () => ({ default: () => null }))
vi.mock('./CostEstimator', () => ({ default: () => null }))
vi.mock('./BatchModeRunner', () => ({ default: () => null }))
vi.mock('./AgentPreviewPanel', () => ({ default: () => null }))
vi.mock('./PromptHistoryPanel', () => ({ default: () => null }))
vi.mock('./ScheduleAgentModal', () => ({ default: () => null }))

import AgentRunner from './AgentRunner'
import { tokenEstimate } from '../lib/useTokenCounter'

const agent = {
  id: 'single-token-estimate-agent',
  name: 'Single Token Estimate Agent',
  description: 'Shows one token estimate per input',
  category: 'Test',
  provider: 'any',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'Keep it short.',
  inputs: [{ id: 'brief', label: 'Brief', type: 'textarea', required: true, placeholder: 'brief' }],
}

function renderRunner() {
  return render(
    <MemoryRouter>
      <AgentRunner agent={agent} />
    </MemoryRouter>
  )
}

function tokenStatuses() {
  return screen
    .queryAllByRole('status')
    .filter((node) => /tokens/.test(node.getAttribute('aria-label') || ''))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('AgentRunner token estimates', () => {
  it('shows one estimate per input instead of two conflicting numbers', () => {
    renderRunner()

    expect(tokenStatuses()).toHaveLength(1)
    expect(screen.queryByText(/Est\. Tokens/)).not.toBeInTheDocument()
  })

  it('labels the estimate it keeps with the text it covers', () => {
    renderRunner()

    fireEvent.change(screen.getByPlaceholderText('brief'), {
      target: { value: 'Hello there token counter' },
    })
    act(() => {
      vi.advanceTimersByTime(400)
    })

    const expected = tokenEstimate('Hello there token counter').toLocaleString()
    expect(screen.getByText(`📝 Words: 4`)).toBeInTheDocument()
    expect(
      screen.getByRole('status', { name: new RegExp(`Estimated ${expected} tokens in this input`) })
    ).toBeInTheDocument()
    expect(tokenStatuses()).toHaveLength(1)
  })

  it('does not fall back to a characters divided by four estimate', () => {
    renderRunner()

    fireEvent.change(screen.getByPlaceholderText('brief'), {
      target: { value: 'x'.repeat(400) },
    })
    act(() => {
      vi.advanceTimersByTime(400)
    })

    // 400 characters is a 100-token inline estimate; the shared estimator
    // counts differently and is the only number the user should see.
    expect(screen.queryByText(/Est\. Tokens: 100/)).not.toBeInTheDocument()
    expect(tokenStatuses()).toHaveLength(1)
  })
})
