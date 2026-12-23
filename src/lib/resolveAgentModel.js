// Single source of truth for selectable model IDs.
// To add or remove a built-in model, update this table and add matching
// entries in src/lib/modelPricing.js (a test enforces pricing coverage).
// Providers that return their catalogue at runtime (Gemini) register the
// fetched models with registerProviderModels() below, so dropdowns and
// validation read the same list.
// Verified stable API model endpoints - removed deprecated/future placeholders
export const MODELS = {
  openai: [
    { value: 'gpt-4o', label: 'GPT-4o' },
    { value: 'gpt-4o-mini', label: 'GPT-4o Mini' },
    { value: 'o1-mini', label: 'o1-mini' },
    { value: 'o3-mini', label: 'o3-mini' },
  ],
  anthropic: [
    { value: 'claude-3-5-sonnet-20241022', label: 'Claude 3.5 Sonnet' },
    { value: 'claude-3-5-haiku-20241022', label: 'Claude 3.5 Haiku' },
    { value: 'claude-3-opus-20240229', label: 'Claude 3 Opus' },
  ],
  gemini: [
    { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { value: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
    { value: 'gemini-2.0-flash-exp', label: 'Gemini 2.0 Flash (Exp)' },
  ],
  openrouter: [
    { value: 'openai/gpt-4o-mini', label: 'GPT-4o Mini' },
    { value: 'anthropic/claude-3.5-sonnet', label: 'Claude 3.5 Sonnet' },
    { value: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  ],
}

export const MODEL_MAP = {
  openai: MODELS.openai[0].value,
  anthropic: MODELS.anthropic[0].value,
  gemini: MODELS.gemini[0].value,
  openrouter: MODELS.openrouter[0].value,
}

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

const PROVIDER_LABELS = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
}

const registeredModels = new Map()

function normalizeModels(models) {
  if (!Array.isArray(models)) return []
  const seen = new Set()
  const normalized = []
  for (const model of models) {
    const value = typeof model?.value === 'string' ? model.value.trim() : ''
    if (!value || seen.has(value)) continue
    seen.add(value)
    const label = typeof model.label === 'string' && model.label.trim() ? model.label.trim() : value
    normalized.push({ value, label })
  }
  return normalized
}

/**
 * Register models fetched from a provider at runtime (for example Gemini).
 * These are merged after the built-in list and returned by getProviderModels.
 */
export function registerProviderModels(provider, models) {
  if (typeof provider !== 'string' || !provider.trim()) return []
  registeredModels.set(provider.trim(), normalizeModels(models))
  return getProviderModels(provider.trim())
}

/** Remove runtime models for one provider, or all providers when omitted. */
export function resetProviderModels(provider) {
  if (typeof provider === 'string') registeredModels.delete(provider)
  else registeredModels.clear()
}

/** The canonical, current list of selectable models for a provider. */
export function getProviderModels(provider) {
  if (typeof provider !== 'string' || !provider) return []
  const builtIn = hasOwn(MODELS, provider) ? MODELS[provider] : []
  const dynamic = registeredModels.get(provider) || []
  const seen = new Set(builtIn.map((model) => model.value))
  return [...builtIn, ...dynamic.filter((model) => !seen.has(model.value))]
}

/** True when a model ID is known for the provider, including runtime models. */
export function isSupportedModel(provider, model) {
  if (typeof model !== 'string' || !model.trim()) return false
  return getProviderModels(provider).some((entry) => entry.value === model.trim())
}

/**
 * Returns a user-facing explanation when an explicit model selection is not
 * in the provider's known list, or '' when it is valid (or left unset).
 */
export function getModelValidationError(provider, model) {
  if (model == null || model === '') return ''
  const label = PROVIDER_LABELS[provider] || provider || 'this provider'
  const value = typeof model === 'string' ? model.trim() : String(model).trim()
  if (!value) return ''
  if (isSupportedModel(provider, value)) return ''
  return `The selected model "${value}" is not supported by ${label}. Choose a model from the list before running. If this is a newly released model, add it to src/lib/resolveAgentModel.js and its pricing to src/lib/modelPricing.js.`
}

export class UnsupportedModelError extends Error {
  constructor(provider, model) {
    super(
      getModelValidationError(provider, model) ||
        `The selected model "${model}" is not supported by ${provider || 'this provider'}.`
    )
    this.name = 'UnsupportedModelError'
    this.provider = provider
    this.model = model
  }
}

export function resolveAgentModel(agent, actualProvider, selectedModel) {
  // An explicit selection must be honoured as-is or rejected: silently
  // substituting another model makes the run disagree with the interface.
  if (typeof selectedModel === 'string' && selectedModel.trim()) {
    const chosen = selectedModel.trim()
    if (!isSupportedModel(actualProvider, chosen)) {
      throw new UnsupportedModelError(actualProvider, chosen)
    }
    return chosen
  }

  const definition = agent && typeof agent === 'object' ? agent : {}

  if (definition.models && hasOwn(definition.models, actualProvider)) {
    return definition.models[actualProvider]
  }

  if (
    definition.model &&
    (actualProvider === definition.defaultProvider || actualProvider === definition.provider)
  ) {
    return definition.model
  }

  return hasOwn(MODEL_MAP, actualProvider) ? MODEL_MAP[actualProvider] : MODEL_MAP.openai
}
