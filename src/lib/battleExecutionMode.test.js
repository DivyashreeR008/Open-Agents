import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BATTLE_EXECUTION_MODE_KEY,
  EXECUTION_MODES,
  getBattleExecutionMode,
  normalizeBattleExecutionMode,
  setBattleExecutionMode,
} from './battleExecutionMode'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('battleExecutionMode', () => {
  it('defaults to parallel when localStorage is empty or invalid', () => {
    expect(getBattleExecutionMode()).toBe(EXECUTION_MODES.PARALLEL)

    localStorage.setItem(BATTLE_EXECUTION_MODE_KEY, 'unexpected-value')
    expect(getBattleExecutionMode()).toBe(EXECUTION_MODES.PARALLEL)
    expect(normalizeBattleExecutionMode(undefined)).toBe(EXECUTION_MODES.PARALLEL)
  })

  it('persists sequential and parallel preferences in localStorage', () => {
    expect(setBattleExecutionMode(EXECUTION_MODES.SEQUENTIAL)).toBe(true)
    expect(localStorage.getItem(BATTLE_EXECUTION_MODE_KEY)).toBe('sequential')
    expect(getBattleExecutionMode()).toBe('sequential')

    expect(setBattleExecutionMode(EXECUTION_MODES.PARALLEL)).toBe(true)
    expect(localStorage.getItem(BATTLE_EXECUTION_MODE_KEY)).toBe('parallel')
    expect(getBattleExecutionMode()).toBe('parallel')
  })

  it('handles storage errors safely without throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded')
    })

    expect(getBattleExecutionMode()).toBe(EXECUTION_MODES.PARALLEL)
    expect(setBattleExecutionMode(EXECUTION_MODES.SEQUENTIAL)).toBe(false)
  })
})
