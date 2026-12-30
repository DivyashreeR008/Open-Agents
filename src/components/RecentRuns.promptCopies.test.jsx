import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RecentRuns from './RecentRuns'
import { useHistory } from '../lib/useHistory'

const prompt = (id, text, favorite = false) => ({ id, text, favorite, createdAt: Date.now() })
const run = (id, topic) => ({
  id,
  agentName: id,
  inputs: { topic },
  output: 'done',
  timestamp: Date.now(),
})

function Harness() {
  const { history, deleteRun, clearHistory } = useHistory()
  return <RecentRuns history={history} onDelete={deleteRun} onClearAll={clearHistory} />
}

const seed = (runs) => {
  localStorage.setItem('OpenAgents_history', JSON.stringify(runs))
  localStorage.setItem(
    'oa_prompt_history',
    JSON.stringify([
      prompt('p1', 'Draft a memo'),
      prompt('p2', 'Draft a memo', true),
      prompt('p3', 'Unused'),
    ])
  )
}
const promptIds = () => JSON.parse(localStorage.getItem('oa_prompt_history')).map((p) => p.id)
const openClear = () => fireEvent.click(screen.getByRole('button', { name: 'Clear all history' }))
const confirmClear = () => fireEvent.click(screen.getByRole('button', { name: 'Clear history' }))
const option = () => screen.getByRole('checkbox', { name: /Also delete 1 matching prompt/ })

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('RecentRuns copies in prompt history', () => {
  it('leaves saved prompts alone by default', () => {
    seed([run('a', 'Draft a memo')])
    render(<Harness />)
    openClear()

    expect(screen.getByText(/Prompts saved in Prompt History are kept separately/)).toBeVisible()
    expect(option()).not.toBeChecked()
    confirmClear()

    expect(promptIds()).toEqual(['p1', 'p2', 'p3'])
    expect(screen.getByRole('status').textContent).toBe(
      'Run history and analytics usage records cleared.'
    )
  })

  it('deletes matching non-favorite prompts when asked', () => {
    seed([run('a', 'Draft a memo')])
    render(<Harness />)
    openClear()
    fireEvent.click(option())
    confirmClear()

    expect(promptIds()).toEqual(['p2', 'p3'])
    expect(screen.getByRole('status')).toHaveTextContent(
      'Matching prompts deleted from Prompt History.'
    )
  })

  it('says so when the prompts could not be deleted', () => {
    seed([run('a', 'Draft a memo')])
    render(<Harness />)
    openClear()
    fireEvent.click(option())
    const setItem = Storage.prototype.setItem
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === 'oa_prompt_history') throw new DOMException('full', 'QuotaExceededError')
      setItem.call(this, key, value)
    })
    confirmClear()

    expect(screen.getByRole('status')).toHaveTextContent(
      'Matching prompts could not be deleted from Prompt History.'
    )
  })

  it('keeps the prompts too when the runs could not be cleared', () => {
    seed([run('a', 'Draft a memo')])
    render(<Harness />)
    openClear()
    fireEvent.click(option())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    confirmClear()

    expect(screen.getByRole('status')).toHaveTextContent('Run history could not be cleared.')
    expect(promptIds()).toEqual(['p1', 'p2', 'p3'])
  })

  it('notes a prompt that is still saved after deleting one run', () => {
    seed([run('a', 'Draft a memo')])
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete run' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'Run deleted. Its prompt is still saved in Prompt History.'
    )
    expect(promptIds()).toEqual(['p1', 'p2', 'p3'])
  })

  it('offers nothing and notes nothing without a match', () => {
    seed([run('a', 'Something else')])
    render(<Harness />)
    openClear()
    expect(screen.queryByRole('checkbox', { name: /matching prompt/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete run' }))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
