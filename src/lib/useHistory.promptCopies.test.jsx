import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countRunsUsing, deleteRunsUsing } from './useHistory'
import { countPromptsMatching, deletePromptsMatching } from './usePromptHistory'
import { ACTIVITY_EVENT } from './agentActivity'
import { readStoredList } from '../test/storageTestHelpers'

const runs = [
  { id: 'exact', inputs: { topic: '  Draft a memo \n', tone: 'calm' } },
  { id: 'partial', inputs: { topic: 'Draft a memo please' } },
  { id: 'none' },
  { id: 'odd', inputs: 'Draft a memo' },
  { id: 'numbers', inputs: { count: 3, nested: { text: 'Draft a memo' }, empty: '' } },
]
const prompts = [
  { id: 'p1', text: 'Draft a memo', favorite: false },
  { id: 'p2', text: 'Draft a memo', favorite: true },
  { id: 'p3', text: 'Something else', favorite: false },
  { id: 'p4', text: '', favorite: false },
]

const stored = (key) => readStoredList(key)
const refuseWrites = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('OpenAgents_history', JSON.stringify(runs))
  localStorage.setItem('oa_prompt_history', JSON.stringify(prompts))
})
afterEach(() => vi.restoreAllMocks())

describe('copies of a prompt in run history', () => {
  it('matches only a whole input value, ignoring surrounding space', () => {
    expect(countRunsUsing(['Draft a memo'])).toBe(1)
    expect(countRunsUsing(['', 'D'])).toBe(0)
  })

  it('deletes the matching runs and announces the change', () => {
    const listener = vi.fn()
    window.addEventListener(ACTIVITY_EVENT, listener)

    expect(deleteRunsUsing(['Draft a memo']).ok).toBe(true)

    window.removeEventListener(ACTIVITY_EVENT, listener)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(stored('OpenAgents_history').map((run) => run.id)).toEqual([
      'partial',
      'none',
      'odd',
      'numbers',
    ])
  })

  it('reports a refused write', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    refuseWrites()
    expect(deleteRunsUsing(['Draft a memo']).ok).toBe(false)
  })
})

describe('copies of a run input in prompt history', () => {
  it('counts saved prompts, favorites only on request', () => {
    expect(countPromptsMatching(runs)).toBe(1)
    expect(countPromptsMatching(runs, { includeFavorites: true })).toBe(2)
  })

  it('deletes matching prompts and keeps favorites', () => {
    expect(deletePromptsMatching(runs).ok).toBe(true)
    expect(stored('oa_prompt_history').map((prompt) => prompt.id)).toEqual(['p2', 'p3', 'p4'])
  })

  it('reports a refused write', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    refuseWrites()
    expect(deletePromptsMatching(runs).ok).toBe(false)
  })

  it('finds a run whose stored copy had a pasted secret redacted', () => {
    localStorage.setItem(
      'OpenAgents_history',
      JSON.stringify([{ id: 'r', inputs: { topic: 'Log in with password: [REDACTED] now' } }])
    )
    expect(countRunsUsing(['Log in with password: hunter2secret now'])).toBe(1)
  })
})
