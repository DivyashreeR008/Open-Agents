import { stripCredentialFields } from './secretPolicy'

export const BATTLE_RESULTS_KEY = 'oa_battle_results'
export const MAX_SAVED_BATTLES = 5

function readBattles() {
  try {
    const value = JSON.parse(localStorage.getItem(BATTLE_RESULTS_KEY))
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

// Fields are picked one by one so API keys, prompts and inputs can never ride along.
export function saveBattle({ id, agent, results, firstFinisher }) {
  const entry = {
    id,
    savedAt: Date.now(),
    agent: { id: agent.id, name: agent.name, outputType: agent.outputType },
    results: Object.fromEntries(
      Object.entries(results).map(([provider, { status, content, error, duration }]) => [
        provider,
        // A provider error can echo the key back.
        { status, loading: false, content, error: stripCredentialFields(error), duration },
      ])
    ),
    firstFinisher,
  }
  const others = readBattles().filter((battle) => battle?.id !== id)
  try {
    localStorage.setItem(
      BATTLE_RESULTS_KEY,
      JSON.stringify([entry, ...others].slice(0, MAX_SAVED_BATTLES))
    )
    return true
  } catch {
    return false
  }
}

export function loadBattle(id) {
  const battle = readBattles().find((entry) => entry?.id === id)
  const isObject = (value) => !!value && typeof value === 'object'
  return isObject(battle?.agent) && isObject(battle?.results) ? battle : null
}
