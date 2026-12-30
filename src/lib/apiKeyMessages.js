const PROVIDER_LABELS = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
}

export function missingApiKeyMessage({
  provider,
  nextStep = 'Add a key for this provider in the key bar or Settings to continue.',
} = {}) {
  const label = provider && (PROVIDER_LABELS[provider] ?? provider)
  const subject = label ? `An API key for ${label} is missing.` : 'An API key is missing.'
  return `${subject} ${nextStep}`
}

export function unusableApiKeysMessage(providers) {
  const labels = providers.map((provider) => PROVIDER_LABELS[provider] ?? provider).join(', ')
  const [subject, them] =
    providers.length > 1
      ? ['The keys are missing or have expired', 'them']
      : ['The key is missing or has expired', 'it']
  return `No usable API key for ${labels}. ${subject}. Add ${them} in Settings, then try again. Nothing was sent to a provider.`
}

export const MISSING_API_KEY_MESSAGE = missingApiKeyMessage()

export function missingModalApiKeyMessage(provider) {
  return missingApiKeyMessage({
    provider,
    nextStep: 'Enter it in the API key field in this dialog.',
  })
}

export const BATTLE_SETUP_MISSING_API_KEY_MESSAGE = missingApiKeyMessage({
  nextStep: 'Add a key in one of the provider fields below.',
})

export const BATTLE_MISSING_API_KEY_MESSAGE = missingApiKeyMessage({
  nextStep: 'Use Back to Setup to add a key for this provider.',
})

export const AUTOMATION_MISSING_API_KEY_MESSAGE = missingApiKeyMessage({
  nextStep: 'Edit this automation and re-enter its API key.',
})
