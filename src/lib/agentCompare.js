/**
 * Helpers for the agent comparison view. The set of compared agents lives in
 * the URL (`/compare?ids=a,b,c`) so a comparison can be shared, bookmarked, and
 * reached from any page with a plain link.
 */

export const MAX_COMPARE = 3
export const COMPARE_PATH = '/compare'

const PROVIDER_LABELS = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  any: 'Any provider',
}

export function providerLabel(provider) {
  return PROVIDER_LABELS[provider] ?? PROVIDER_LABELS.any
}

/**
 * Agent ids from a search string, in the order given, without blanks or
 * duplicates and capped at MAX_COMPARE.
 * @param {string|null|undefined} value the raw `ids` query parameter
 * @returns {string[]}
 */
export function parseCompareIds(value) {
  const seen = new Set()
  const ids = []
  for (const part of String(value ?? '').split(',')) {
    const id = part.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
    if (ids.length === MAX_COMPARE) break
  }
  return ids
}

/**
 * @param {string[]} ids
 * @returns {string} a link to the comparison of these agents
 */
export function compareUrl(ids = []) {
  const clean = parseCompareIds(Array.isArray(ids) ? ids.join(',') : ids)
  return clean.length
    ? `${COMPARE_PATH}?ids=${clean.map(encodeURIComponent).join(',')}`
    : COMPARE_PATH
}

/**
 * Resolve ids against the catalogue, keeping the requested order.
 * @param {string[]} ids
 * @param {Array<object>} agents
 * @returns {{ selected: object[], missing: string[] }}
 */
export function resolveCompareAgents(ids, agents) {
  const byId = new Map((Array.isArray(agents) ? agents : []).map((agent) => [agent?.id, agent]))
  const selected = []
  const missing = []
  for (const id of ids) {
    const agent = byId.get(id)
    if (agent) selected.push(agent)
    else missing.push(id)
  }
  return { selected, missing }
}

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : '')

/**
 * The attribute rows shown for each agent. Every agent gets a cell in every
 * row, with an explicit "not provided" value, so columns stay aligned.
 * @param {object} agent
 * @returns {Record<string, any>}
 */
export function describeAgent(agent) {
  const inputs = Array.isArray(agent?.inputs) ? agent.inputs : []
  const labelFor = Object.fromEntries(
    inputs.filter((input) => input?.id).map((input) => [input.id, text(input.label) || input.id])
  )
  const exampleSource =
    agent?.exampleInputs &&
    typeof agent.exampleInputs === 'object' &&
    !Array.isArray(agent.exampleInputs)
      ? agent.exampleInputs
      : {}
  const examples = Object.entries(exampleSource)
    .map(([key, value]) => ({
      label: labelFor[key] ?? key,
      value: typeof value === 'string' ? value.trim() : value == null ? '' : String(value),
    }))
    .filter((example) => example.value)

  return {
    description: text(agent?.description),
    category: text(agent?.category),
    provider: providerLabel(agent?.provider),
    model: text(agent?.model),
    outputType: text(agent?.outputType) || 'text',
    inputs: inputs
      .filter((input) => input?.id)
      .map((input) => ({
        label: text(input.label) || input.id,
        required: input.required === true,
      })),
    examples,
  }
}
