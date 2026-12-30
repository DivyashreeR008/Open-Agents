import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PromptHistoryPanel from './PromptHistoryPanel'

const prompt = (id, text, favorite = false) => ({ id, text, favorite, createdAt: Date.now() })
const run = (id, topic) => ({ id, inputs: { topic }, output: 'done' })

const seed = (runs) => {
  localStorage.setItem(
    'oa_prompt_history',
    JSON.stringify([prompt('p1', 'Draft a memo'), prompt('p2', 'Keep me', true)])
  )
  localStorage.setItem('OpenAgents_history', JSON.stringify(runs))
}
const runIds = () => JSON.parse(localStorage.getItem('OpenAgents_history')).map((r) => r.id)
const open = () => render(<PromptHistoryPanel open onClose={() => {}} onUsePrompt={() => {}} />)
const clearAll = () => fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
const deleteFirstHistoryPrompt = () =>
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete prompt' })[1])

const refuseWrites = () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('PromptHistoryPanel copies in recent runs', () => {
  const runs = [run('a', 'Draft a memo'), run('b', 'Unrelated'), run('c', 'Keep me')]

  it('says what is kept and leaves runs alone by default', () => {
    seed(runs)
    open()
    clearAll()

    expect(screen.getByText(/Favorites are kept\. Recent runs on the home page/)).toBeVisible()
    expect(
      screen.getByRole('checkbox', { name: /Also delete 1 recent run that used these prompts/ })
    ).not.toBeChecked()
    confirm()

    expect(runIds()).toEqual(['a', 'b', 'c'])
    expect(screen.queryByText('Draft a memo')).not.toBeInTheDocument()
  })

  it('deletes only the matching runs when asked', () => {
    seed(runs)
    open()
    clearAll()
    fireEvent.click(screen.getByRole('checkbox', { name: /Also delete 1 recent run/ }))
    confirm()

    expect(runIds()).toEqual(['b', 'c'])
  })

  it('offers no checkbox when no run matches', () => {
    seed([run('b', 'Unrelated')])
    open()
    clearAll()

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('says so when the runs could not be deleted', () => {
    seed(runs)
    open()
    clearAll()
    fireEvent.click(screen.getByRole('checkbox', { name: /Also delete 1 recent run/ }))
    const setItem = Storage.prototype.setItem
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === 'OpenAgents_history') throw new DOMException('full', 'QuotaExceededError')
      setItem.call(this, key, value)
    })
    confirm()

    expect(screen.getByText(/Recent runs could not be deleted/)).toBeVisible()
  })

  it('forgets an armed clear and its ticked box when the panel closes', () => {
    seed(runs)
    const panel = (isOpen) => (
      <PromptHistoryPanel open={isOpen} onClose={() => {}} onUsePrompt={() => {}} />
    )
    const { rerender } = render(panel(true))
    clearAll()
    fireEvent.click(screen.getByRole('checkbox', { name: /Also delete 1 recent run/ }))
    rerender(panel(false))
    rerender(panel(true))

    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()
    clearAll()
    expect(screen.getByRole('checkbox', { name: /Also delete 1 recent run/ })).not.toBeChecked()
  })

  it('does not claim a delete that storage refused', () => {
    seed(runs)
    open()
    refuseWrites()
    deleteFirstHistoryPrompt()
    expect(screen.getByText('The prompt could not be deleted.')).toBeVisible()

    clearAll()
    confirm()
    expect(screen.getByText('The prompts could not be deleted.')).toBeVisible()
    expect(screen.getByText('Draft a memo')).toBeVisible()
  })

  it('notes the runs that still contain a single deleted prompt', () => {
    seed(runs)
    open()
    deleteFirstHistoryPrompt()

    expect(screen.getByText(/Prompt deleted\. 1 recent run still contains it\./)).toHaveAttribute(
      'role',
      'status'
    )
    expect(runIds()).toEqual(['a', 'b', 'c'])
  })

  it('adds no note when no run contains the deleted prompt', () => {
    seed([run('b', 'Unrelated')])
    open()
    deleteFirstHistoryPrompt()

    expect(screen.queryByText(/Prompt deleted/)).not.toBeInTheDocument()
  })
})
