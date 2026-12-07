/**
 * Persists the user's preferred Battle Mode execution strategy in localStorage.
 * Defaults to 'parallel' so existing behavior stays unchanged unless the user
 * opts into rate-limit-aware 'sequential' execution.
 */

export const BATTLE_EXECUTION_MODE_KEY = 'OpenAgents_battle_execution_mode'

export const EXECUTION_MODES = Object.freeze({
  PARALLEL: 'parallel',
  SEQUENTIAL: 'sequential',
})

/**
 * Normalize an arbitrary value into a valid execution mode.
 * @param {unknown} mode
 * @returns {'parallel' | 'sequential'}
 */
export function normalizeBattleExecutionMode(mode) {
  return mode === EXECUTION_MODES.SEQUENTIAL ? EXECUTION_MODES.SEQUENTIAL : EXECUTION_MODES.PARALLEL
}

/**
 * Read the saved battle execution mode from localStorage, defaulting to 'parallel'.
 * @returns {'parallel' | 'sequential'}
 */
export function getBattleExecutionMode() {
  try {
    const stored = globalThis.localStorage?.getItem(BATTLE_EXECUTION_MODE_KEY)
    return normalizeBattleExecutionMode(stored)
  } catch {
    return EXECUTION_MODES.PARALLEL
  }
}

/**
 * Persist the battle execution mode preference to localStorage.
 * @param {unknown} mode
 * @returns {boolean} whether the write succeeded
 */
export function setBattleExecutionMode(mode) {
  const normalized = normalizeBattleExecutionMode(mode)
  try {
    globalThis.localStorage?.setItem(BATTLE_EXECUTION_MODE_KEY, normalized)
    return true
  } catch {
    return false
  }
}
