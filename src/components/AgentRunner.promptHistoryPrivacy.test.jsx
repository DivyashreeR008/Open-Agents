import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./ApiKeyBar', () => ({ default: () => null }))
vi.mock('./ApiKeyInfo', () => ({ default: () => null }))
vi.mock('./OutputRenderer', () => ({ default: ({ content }) => <div>{content}</div> }))
vi.mock('./VoiceInput', () => ({ default: () => null }))
vi.mock('./RunRating', () => ({ default: () => null }))
vi.mock('./SuggestedChainPills', () => ({ default: () => null }))
vi.mock('./CostEstimator', () => ({ default: () => null }))
vi.mock('./TokenCounter', () => ({ default: () => null }))
vi.mock('./BatchModeRunner', () => ({ default: () => null }))
vi.mock('./AgentPreviewPanel', () => ({ default: () => null }))
vi.mock('./ScheduleAgentModal', () => ({ default: () => null }))
vi.mock('./PromptHistoryPanel', () => ({ default: () => null }))

import AgentRunner from './AgentRunner'

const STORAGE_KEY = 'oa_prompt_history'

const agent = {
  id: 'privacy-agent',
  name: 'Privacy Agent',
  description: 'Exercises prompt history privacy warnings',
  category: 'Test',
  provider: 'openai',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'Test prompt.',
  inputs: [
    { id: 'title', label: 'Title', type: 'text' },
    { id: 'body', label: 'Body', type: 'textarea' },
  ],
}

function renderRunner() {
  return render(
    <MemoryRouter>
      <AgentRunner agent={agent} />
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('AgentRunner prompt history privacy', () => {
  it('shows the storage disclosure and reminds on paste that saving is explicit', () => {
    renderRunner()

    expect(
      screen.getByText(
        /Prompt History is stored in this browser \(localStorage\) and is not encrypted/
      )
    ).toBeInTheDocument()

    fireEvent.paste(screen.getByLabelText('Title'))

    expect(screen.getByText(/Pasted text stays in this input/)).toBeInTheDocument()
    expect(
      screen.getByText(/Prompt History only records it if you click Save Prompt/)
    ).toBeInTheDocument()
  })

  it('flags sensitive input before saving and lets the user leave it out of history', () => {
    renderRunner()
    const title = screen.getByLabelText('Title')
    fireEvent.change(title, {
      target: { value: 'Use sk-proj-1234567890abcdefghij for user@example.com' },
    })

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /save prompt/i }))

    const alert = screen.getByRole('alert', { name: 'This prompt may contain sensitive data' })
    expect(alert).toHaveTextContent('API key or token')
    expect(alert).toHaveTextContent('Email address')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: "Don't save to history" }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(screen.getByText('Prompt was not added to Prompt History.')).toBeInTheDocument()
  })

  it('redacts recognized values when saving and records that the entry was redacted', () => {
    renderRunner()
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Use sk-proj-1234567890abcdefghij for the launch plan' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save prompt/i }))

    fireEvent.click(screen.getByRole('button', { name: 'Redact and save' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(
      screen.getByText('Saved to Prompt History with recognized sensitive values redacted.')
    ).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual([
      expect.objectContaining({
        text: 'Use [REDACTED] for the launch plan',
        agentId: 'privacy-agent',
        agentName: 'Privacy Agent',
        redacted: true,
      }),
    ])
  })

  it('allows an explicit save-without-redacting choice and says so', () => {
    renderRunner()
    fireEvent.change(screen.getByLabelText('Body'), {
      target: { value: 'Email user@example.com about the release.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save prompt/i }))

    expect(
      screen.getByRole('alert', { name: 'This prompt may contain sensitive data' })
    ).toHaveTextContent('Email address')
    fireEvent.click(screen.getByRole('button', { name: 'Save without redacting' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(
      screen.getByText('Saved to Prompt History as entered, including the possible sensitive data.')
    ).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))[0].text).toBe(
      'Email user@example.com about the release.'
    )
  })
})
