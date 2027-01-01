/**
 * Catalogue search helpers.
 *
 * A catalogue entry is more than its name: input labels, example inputs and
 * instructions all describe what an agent can do. Indexing them together keeps
 * search consistent in HomePage and the match explanation on AgentCard.
 */

const PROVIDER_LABELS = {
  any: 'Any provider',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
}

function toValues(value) {
  if (typeof value === 'string') return value.trim() ? [value] : []
  if (typeof value === 'number' || typeof value === 'boolean') return [String(value)]
  if (Array.isArray(value)) return value.flatMap(toValues)
  if (value && typeof value === 'object') return Object.values(value).flatMap(toValues)
  return []
}

function inputFieldValues(agent) {
  if (!Array.isArray(agent?.inputs)) return []
  return agent.inputs.flatMap((input) => [input?.label, input?.placeholder]).filter(Boolean)
}

function providerValues(agent) {
  const provider = typeof agent?.provider === 'string' && agent.provider ? agent.provider : 'any'
  return [provider, PROVIDER_LABELS[provider] || provider]
}

/**
 * Ordered by how directly each field identifies an agent's purpose. `weight`
 * determines the rank of a match; it is the highest weight among matching
 * fields so several weak mentions never outrank a name match.
 */
const SEARCH_FIELDS = [
  { key: 'name', label: 'name', weight: 100, values: (agent) => toValues(agent?.name) },
  {
    key: 'description',
    label: 'description',
    weight: 70,
    values: (agent) => toValues(agent?.description),
  },
  { key: 'tags', label: 'tags', weight: 65, values: (agent) => toValues(agent?.tags) },
  { key: 'category', label: 'category', weight: 60, values: (agent) => toValues(agent?.category) },
  {
    key: 'inputs',
    label: 'input fields',
    weight: 40,
    values: inputFieldValues,
  },
  {
    key: 'examples',
    label: 'example inputs',
    weight: 35,
    values: (agent) => toValues(agent?.exampleInputs),
  },
  {
    key: 'instructions',
    label: 'instructions',
    weight: 10,
    values: (agent) => toValues(agent?.systemPrompt),
  },
  { key: 'provider', label: 'provider', weight: 55, values: providerValues },
  { key: 'id', label: 'agent ID', weight: 50, values: (agent) => toValues(agent?.id) },
  { key: 'model', label: 'model', weight: 45, values: (agent) => toValues(agent?.model) },
]

const WORD_CHAR = /[\p{L}\p{N}]/u

export function normalizeSearchQuery(query) {
  return String(query ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/**
 * A one-character letter or digit only matches at the start of a word/token.
 * Otherwise a query like "a" would match nearly every agent through incidental
 * letters in prose. Punctuation such as "(" and "*" stays a plain substring so
 * searches for notation still work.
 */
function matchesText(text, query) {
  if (query.length === 1 && WORD_CHAR.test(query)) {
    let from = 0
    while (from < text.length) {
      const index = text.indexOf(query, from)
      if (index === -1) return false
      if (index === 0 || !WORD_CHAR.test(text[index - 1])) return true
      from = index + 1
    }
    return false
  }
  return text.includes(query)
}

function indexAgent(agent) {
  return SEARCH_FIELDS.map((field) => ({
    label: field.label,
    weight: field.weight,
    values: field
      .values(agent)
      .map((value) => String(value).toLowerCase())
      .filter(Boolean),
  })).filter((field) => field.values.length > 0)
}

/**
 * Pre-compute lowercase searchable fields once per catalogue load.
 * Returns a Map keyed by the agent object.
 */
export function buildSearchIndex(agents) {
  const index = new Map()
  for (const agent of agents || []) {
    index.set(agent, indexAgent(agent))
  }
  return index
}

function scoreIndexedAgent(entry, query) {
  if (!query) return { score: 0, matchedFields: [] }
  let score = 0
  const matchedFields = []
  for (const field of entry || []) {
    if (field.values.some((value) => matchesText(value, query))) {
      matchedFields.push(field.label)
      if (field.weight > score) score = field.weight
    }
  }
  return { score, matchedFields }
}

/**
 * Rank an agent against a search query using a pre-built index entry.
 * `score === 0` means the agent does not match.
 */
export function scoreAgentSearch(entry, query) {
  return scoreIndexedAgent(entry, normalizeSearchQuery(query))
}

/**
 * Return the labels of every field that matches `query`, in display order.
 * AgentCard uses this for its screen-reader match description.
 */
export function getMatchedSearchFields(agent, query) {
  const normalized = normalizeSearchQuery(query)
  if (!normalized) return []
  return scoreIndexedAgent(indexAgent(agent), normalized).matchedFields
}
