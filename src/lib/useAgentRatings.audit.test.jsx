import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAgentRatings } from './useAgentRatings'
import { matchesStorageKey } from '../test/storageTestHelpers'

const mount = () => renderHook(() => useAgentRatings())
const rate = (hook, value, agent = 'a1') => act(() => hook.result.current.rateAgent(agent, value))
const info = (hook, agent = 'a1') => hook.result.current.getAgentRatingInfo(agent)

const failFor = (...keys) => {
  const original = Storage.prototype.setItem
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
    if (keys.some((target) => matchesStorageKey(key, target))) throw new Error('quota')
    return original.call(this, key, value)
  })
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('rating arithmetic', () => {
  it.each(['up', 'down'])('records %s once and keeps it on a repeated click', (value) => {
    const hook = mount()
    rate(hook, value)
    expect(info(hook)).toMatchObject({ [value]: 1, total: 1 })
    expect(hook.result.current.getUserVote('a1')).toBe(value)
    rate(hook, value)
    expect(info(hook)).toMatchObject({ [value]: 1, total: 1 })
    expect(hook.result.current.getUserVote('a1')).toBe(value)
  })

  it.each([
    ['up', 'down'],
    ['down', 'up'],
  ])('moves one count when switching from %s to %s', (from, to) => {
    const hook = mount()
    rate(hook, from)
    rate(hook, to)
    expect(info(hook)).toMatchObject({ [from]: 0, [to]: 1, total: 1 })
  })

  it('never goes below zero when a stored vote has no count', () => {
    localStorage.setItem('oa_rating_votes', JSON.stringify({ a1: 'up' }))
    const hook = mount()
    rate(hook, 'up')
    expect(info(hook)).toMatchObject({ up: 0, down: 0 })
  })

  it('rounds the percentage', () => {
    localStorage.setItem('oa_ratings', JSON.stringify({ a1: { up: 2, down: 1 } }))
    expect(info(mount())).toEqual({ up: 2, down: 1, total: 3, percentage: 67 })
  })

  it.each([
    ['', 'up'],
    ['a1', 'sideways'],
  ])('writes nothing for agent "%s" and vote "%s"', (agent, value) => {
    const write = vi.spyOn(Storage.prototype, 'setItem')
    rate(mount(), value, agent)
    expect(write).not.toHaveBeenCalled()
  })

  it('renders with malformed storage', () => {
    localStorage.setItem('oa_ratings', '{bad')
    localStorage.setItem('oa_rating_votes', '{bad')
    const hook = mount()
    expect(info(hook)).toMatchObject({ total: 0 })
    expect(hook.result.current.getUserVote('a1')).toBeNull()
  })
})

describe('rating write failures', () => {
  it('does not write the vote when the counts cannot be saved', () => {
    failFor('oa_ratings')
    const hook = mount()
    rate(hook, 'up')
    expect(localStorage.getItem('oa_rating_votes')).toBeNull()
    expect(info(hook)).toMatchObject({ total: 0 })
  })

  it('does not notify other hooks when the counts cannot be saved', () => {
    const first = mount()
    const second = mount()
    failFor('oa_ratings')
    const read = vi.spyOn(Storage.prototype, 'getItem')
    rate(first, 'up')
    expect(read.mock.calls.filter(([key]) => key === 'oa_ratings')).toHaveLength(2)
    expect(info(second)).toMatchObject({ total: 0 })
  })
})

describe('rating listeners', () => {
  it('updates every mounted hook and reads the vote from storage', () => {
    const first = mount()
    const second = mount()
    rate(first, 'up')
    expect(info(second)).toMatchObject({ up: 1 })
    expect(second.result.current.getUserVote('a1')).toBe('up')
  })

  it('refreshes after a change from another tab', () => {
    const hook = mount()
    localStorage.setItem('oa_ratings', JSON.stringify({ a1: { up: 7, down: 0 } }))
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'oa_ratings' })))
    expect(info(hook)).toMatchObject({ up: 7 })
  })

  it('removes the window listener on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const hook = mount()
    const [, handler] = add.mock.calls.find(([type]) => type === 'storage')
    hook.unmount()
    expect(remove).toHaveBeenCalledWith('storage', handler)

    const read = vi.spyOn(Storage.prototype, 'getItem')
    const other = mount()
    read.mockClear()
    rate(other, 'up')
    // One read to rate and one refresh: only the mounted hook is still listening.
    expect(read.mock.calls.filter(([key]) => key === 'oa_ratings')).toHaveLength(3)
  })
})
