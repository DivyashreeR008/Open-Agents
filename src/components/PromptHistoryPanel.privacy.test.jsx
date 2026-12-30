import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import PromptHistoryPanel from './PromptHistoryPanel'

const STORAGE_KEY = 'oa_prompt_history'

function seed(prompts) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts))
}

beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('PromptHistoryPanel privacy and sensitive history controls', () => {
  it('shows the local-storage privacy note, warns about sensitive entries, and redacts one', () => {
    seed([
      {
        id: 'p1',
        text: 'Check api_key=abcd1234efgh for user@example.com',
        favorite: false,
        agentName: 'Reviewer',
        createdAt: Date.now() - 1000,
      },
    ])
    render(<PromptHistoryPanel open onClose={vi.fn()} onUsePrompt={vi.fn()} />)

    expect(screen.getByRole('note', { name: 'Prompt history privacy' })).toHaveTextContent(
      /Prompt History is stored in this browser \(localStorage\) and is not encrypted/
    )
    const warning = screen.getByText(/Possible sensitive data:/)
    expect(warning).toHaveTextContent('Password or secret assignment')
    expect(warning).toHaveTextContent('Email address')

    fireEvent.click(
      screen.getByRole('button', { name: 'Redact sensitive values in this saved prompt' })
    )

    expect(
      screen.getByText('Recognized sensitive values were redacted in the saved prompt.')
    ).toBeInTheDocument()
    expect(screen.getByText('Redacted before saving')).toBeInTheDocument()
    expect(screen.queryByText(/Possible sensitive data:/)).not.toBeInTheDocument()
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY))[0]
    expect(stored.text).toBe('Check api_key=[REDACTED] for [REDACTED_EMAIL]')
    expect(stored.redacted).toBe(true)
  })

  it('confirms before removing all saved prompts including favorites', () => {
    seed([
      { id: 'favorite', text: 'Favorite prompt', favorite: true, createdAt: 2 },
      { id: 'regular', text: 'Regular prompt', favorite: false, createdAt: 1 },
    ])
    render(<PromptHistoryPanel open onClose={vi.fn()} onUsePrompt={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Remove all including favorites' }))
    expect(screen.getByText('Remove all saved prompts, including favorites?')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      screen.queryByText('Remove all saved prompts, including favorites?')
    ).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Remove all including favorites' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove all' }))

    expect(
      screen.getByText('All saved prompts, including favorites, were removed.')
    ).toBeInTheDocument()
    expect(screen.getByText(/No saved prompts yet/)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual([])
  })
})
