/**
 * Agent search and filtering shared by the landing page finder and the full
 * catalogue, so both surfaces return the same agents for the same query.
 */

export const PROVIDER_LABELS = {
  any: 'Any Provider',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
}

export const providerOf = (agent) => agent?.provider || 'any'
export const providerLabel = (provider) => PROVIDER_LABELS[provider] || provider

/** Lower-cased searchable text per agent, built once per catalogue load. */
export function buildSearchIndex(agents) {
  const index = new Map()
  for (const agent of agents) {
    const provider = providerOf(agent)
    index.set(
      agent,
      [
        agent.name,
        agent.description,
        agent.category,
        agent.id,
        agent.model,
        PROVIDER_LABELS[provider],
        provider,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
    )
  }
  return index
}

export function matchesFilters(agent, { query = '', category = null, provider = null }, index) {
  if (category && agent.category !== category) return false
  if (provider && providerOf(agent) !== provider) return false
  const normalizedQuery = query.trim().toLowerCase()
  return !normalizedQuery || (index.get(agent) || '').includes(normalizedQuery)
}

/** Count agents per key, skipping agents that have no value for it. */
export function countBy(agents, getKey) {
  const counts = {}
  for (const agent of agents) {
    const key = getKey(agent)
    if (key) counts[key] = (counts[key] || 0) + 1
  }
  return counts
}

/** Link to the catalogue with the same URL state the catalogue page reads. */
export function catalogueUrl({ query = '', category = null, provider = null } = {}) {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (category) params.set('category', category)
  if (provider) params.set('provider', provider)
  const search = params.toString()
  return search ? `/agents?${search}` : '/agents'
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * A varied starting set for surfaces that preview the catalogue: one agent
 * from each of the largest categories, moving on by one every day. Derived
 * from the data, so it follows the catalogue instead of naming agents by hand.
 */
export function pickPreviewAgents(agents, limit, now = Date.now()) {
  const day = Math.floor(now / DAY_MS)
  const counts = countBy(agents, (agent) => agent.category)
  const largest = Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))
    .slice(0, limit)

  // The stride keeps the picks from sharing a first letter in an A-Z catalogue.
  return largest.map((category, position) => {
    const members = agents.filter((agent) => agent.category === category)
    return members[(day + position * 11) % members.length]
  })
}
