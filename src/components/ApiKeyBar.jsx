import { fetchGeminiModels } from '../lib/llmAdapter'
import { useState, useEffect, useRef } from 'react'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import CustomSelect from './CustomSelect'
import { MODELS } from '../lib/resolveAgentModel'
import ApiKeyInfo from './ApiKeyInfo'
import openaiLogo from '../assets/openai.svg'
import anthropicLogo from '../assets/anthropic.svg'
import geminiLogo from '../assets/gemini.svg'
import openrouterLogo from '../assets/openrouter.svg'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { getGlobalKeys, getAvailableProviders } from '../lib/globalKeys'
import { apiKeyFieldProps } from '../lib/apiKeyFieldProps'
import { readSessionKeyExpiryInfo, validateApiKeyFormat } from '../lib/useApiKey'

const PROVIDERS = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'openrouter', label: 'OpenRouter' },
]

// Models listed for another provider, such as one still selected from before
// a provider switch, are not a Gemini choice and must not be kept for Gemini.
const NON_GEMINI_MODELS = new Set(
  Object.entries(MODELS)
    .filter(([id]) => id !== 'gemini')
    .flatMap(([, models]) => models.map((m) => m.value))
)
const isGeminiChoice = (model) => Boolean(model) && !NON_GEMINI_MODELS.has(model)

const providerLogos = {
  openai: openaiLogo,
  anthropic: anthropicLogo,
  gemini: geminiLogo,
  openrouter: openrouterLogo,
}

const providerUrls = {
  openai: 'https://platform.openai.com/account/api-keys',
  anthropic: 'https://console.anthropic.com/keys',
  gemini: 'https://console.cloud.google.com/apis/credentials',
  openrouter: 'https://openrouter.ai/keys',
}

function ProviderIcon({ provider, label }) {
  const logo = providerLogos[provider]

  if (logo) {
    return (
      <img
        src={logo}
        alt={`${label} logo`}
        width="16"
        height="16"
        className={
          provider === 'openrouter'
            ? 'w-4 h-4 flex-shrink-0 invert dark:invert-0'
            : 'w-4 h-4 flex-shrink-0'
        }
      />
    )
  }

  return (
    <span className="w-4 h-4 bg-zinc-500/10 text-[8px] font-bold text-zinc-600 dark:text-zinc-300 flex items-center justify-center flex-shrink-0">
      OR
    </span>
  )
}

export default function ApiKeyBar({
  provider,
  setProvider,
  apiKey,
  setApiKey,
  saveForSession,
  setSaveForSession,
  agentProvider,
  model,
  setModel,
  apiKeyInputRef,
}) {
  const [showKey, setShowKey] = useState(false)
  const [geminiModels, setGeminiModels] = useState([])
  const [geminiLoading, setGeminiLoading] = useState(false)
  const [geminiError, setGeminiError] = useState(null)
  const [expiryInfo, setExpiryInfo] = useState(() => readSessionKeyExpiryInfo(provider))
  const keyFormatError = validateApiKeyFormat(provider, apiKey)
  // The Gemini lookup resolves later; it must see the model selected by then.
  const modelRef = useRef(model)
  useEffect(() => {
    modelRef.current = model
  }, [model])

  useEffect(() => {
    const updateExpiry = () => setExpiryInfo(readSessionKeyExpiryInfo(provider))
    updateExpiry()
    const timer = setInterval(updateExpiry, 30_000)
    return () => clearInterval(timer)
  }, [provider, apiKey, saveForSession])

  // ── Auto-fill from globally saved keys on mount and provider change
  useEffect(() => {
    const globalKeys = getGlobalKeys()
    const savedKey = globalKeys[provider]
    if (savedKey && !apiKey) {
      setApiKey(savedKey)
    }
  }, [provider])

  // ── Apply saved default provider once on mount, only if the agent
  // doesn't require a specific provider. We only want this on initial
  // mount — not every time `provider` changes — otherwise it would
  // fight the user's own manual selection.
  const hasAppliedDefaultProvider = useRef(false)
  useEffect(() => {
    if (hasAppliedDefaultProvider.current) return
    hasAppliedDefaultProvider.current = true

    const globalKeys = getGlobalKeys()
    const isValidProvider = PROVIDERS.some((p) => p.value === globalKeys.defaultProvider)

    if (agentProvider === 'any' && isValidProvider && provider !== globalKeys.defaultProvider) {
      setProvider(globalKeys.defaultProvider)
    }
  }, [])

  useEffect(() => {
    if (provider !== 'gemini' || !apiKey?.trim()) {
      setGeminiModels([])
      setGeminiError(null)
      return
    }
    // A reply for an earlier provider or key must not replace the current choice.
    let stale = false
    const timer = setTimeout(async () => {
      setGeminiLoading(true)
      setGeminiError(null)
      try {
        const models = await fetchGeminiModels(apiKey)
        if (stale) return
        setGeminiModels(models)
        // Only fill in a model when no Gemini model is selected. A chosen one
        // is kept even if the list lacks it; the notice below asks for another.
        if (models.length > 0 && !isGeminiChoice(modelRef.current)) setModel(models[0].value)
      } catch {
        if (stale) return
        setGeminiError('Could not load Gemini models. Check your API key.')
        setGeminiModels([])
      } finally {
        if (!stale) setGeminiLoading(false)
      }
    }, 400)
    return () => {
      stale = true
      clearTimeout(timer)
      setGeminiLoading(false)
    }
  }, [provider, apiKey])

  // Filter providers if agent requires a specific one
  const savedProviders = new Set(getAvailableProviders().map((p) => p.id))
  const availableProviders = (
    agentProvider === 'any' ? PROVIDERS : PROVIDERS.filter((p) => p.value === agentProvider)
  ).map((p) => ({
    ...p,
    icon: (
      <span className="flex items-center gap-1.5">
        <ProviderIcon provider={p.value} label={p.label} />
        {savedProviders.has(p.value) && (
          <span className="w-1.5 h-1.5 bg-zinc-400 flex-shrink-0" title="Key saved globally" />
        )}
      </span>
    ),
  }))

  const availableModels = provider === 'gemini' ? geminiModels : MODELS[provider] || []
  const modelOptions = availableModels.map((m) => ({ value: m.value, label: m.label }))

  // Keep the active Gemini model visible while the list is loading, after a
  // failed lookup, and when the loaded list does not include it.
  const geminiModelLabel = MODELS.gemini.find((m) => m.value === model)?.label ?? model
  const geminiModelUnlisted =
    provider === 'gemini' &&
    isGeminiChoice(model) &&
    !availableModels.some((m) => m.value === model)
  const geminiModelUnavailable = geminiModelUnlisted && !geminiLoading && geminiModels.length > 0
  if (geminiModelUnlisted) {
    modelOptions.unshift({
      value: model,
      label: geminiModelUnavailable ? `${geminiModelLabel} (unavailable)` : geminiModelLabel,
    })
  }

  useKeyboardShortcuts({
    'Alt+1': () => {
      const p = availableProviders.find((p) => p.value === 'openai')
      if (p) setProvider('openai')
    },
    'Alt+2': () => {
      const p = availableProviders.find((p) => p.value === 'anthropic')
      if (p) setProvider('anthropic')
    },
    'Alt+3': () => {
      const p = availableProviders.find((p) => p.value === 'gemini')
      if (p) setProvider('gemini')
    },
    'Alt+4': () => {
      const p = availableProviders.find((p) => p.value === 'openrouter')
      if (p) setProvider('openrouter')
    },
  })

  return (
    <div className=" border p-3 mb-4 transition-theme dark:bg-surface-card dark:border-border bg-white border-gray-200">
      <div className="flex flex-wrap items-center gap-2">
        {/* Provider Select with Logo */}
        <CustomSelect
          label="Provider"
          value={provider}
          onChange={setProvider}
          options={availableProviders}
          className="w-auto min-w-[130px]"
          triggerClassName="h-8 py-0 px-2.5 font-semibold text-xs border dark:bg-surface-input dark:border-border hover:border-zinc-400 dark:hover:border-zinc-400 bg-white border-gray-200"
        />

        {/* Model Select */}
        <CustomSelect
          label="Model"
          value={model}
          onChange={setModel}
          options={modelOptions}
          disabled={geminiLoading}
          placeholder={geminiLoading ? 'Loading models...' : 'Select Model'}
          className="w-auto min-w-[150px]"
          triggerClassName="h-8 py-0 px-2.5 font-semibold text-xs border dark:bg-surface-input dark:border-border hover:border-zinc-400 dark:hover:border-zinc-400 bg-white border-gray-200"
        />

        {/* API Key Input */}
        <div className="flex-1 min-w-[180px] relative">
          <input
            ref={apiKeyInputRef}
            aria-label="API key"
            type={showKey ? 'text' : 'password'}
            {...apiKeyFieldProps(`api-key-${provider}`)}
            aria-invalid={keyFormatError ? 'true' : undefined}
            aria-describedby={keyFormatError ? 'api-key-format-error' : undefined}
            value={apiKey}
            onChange={(e) => {
              const newKey = e.target.value
              setApiKey(newKey)
              // Auto-clear session storage if user clears the input
              if (!newKey.trim() && saveForSession) {
                setSaveForSession(false)
              }
            }}
            placeholder={`Enter your ${provider} API key...`}
            className="w-full h-8 px-3 pr-10 text-xs font-mono transition-colors dark:bg-surface-input dark:border-border dark:text-text-primary dark:placeholder:text-text-muted bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
          />
          <div className="absolute right-8 top-1/2 -translate-y-1/2">
            <ApiKeyInfo provider={provider} url={providerUrls[provider]} />
          </div>
          <button
            onClick={() => setShowKey(!showKey)}
            className="absolute right-2 top-1/2 -translate-y-1/2 dark:text-text-muted text-gray-400 hover:text-black dark:hover:text-white transition-colors"
            aria-label={showKey ? 'Hide key' : 'Show key'}
          >
            {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>

        {/* Save checkbox */}
        <label
          className={`flex items-center gap-1.5 select-none ${!apiKey?.trim() ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <input
            type="checkbox"
            checked={saveForSession}
            disabled={!apiKey?.trim()}
            onChange={(e) => {
              if (!apiKey?.trim()) return
              setSaveForSession(e.target.checked)
            }}
            className="w-3.5 h-3.5 accent-zinc-500 cursor-pointer disabled:cursor-not-allowed"
          />
          <span className="text-[11px] dark:text-text-secondary text-gray-500 whitespace-nowrap">
            Save for session
          </span>
        </label>
      </div>

      {keyFormatError && (
        <div className="mt-2 border border-red-600/30 bg-red-500/10 px-2.5 py-1.5">
          <p
            id="api-key-format-error"
            role="alert"
            className="text-[11px] font-medium text-red-800 dark:text-red-300"
          >
            {keyFormatError}
          </p>
        </div>
      )}

      {!keyFormatError && expiryInfo && (
        <div className="mt-2 border border-zinc-500/20 bg-zinc-500/10 px-2.5 py-1.5">
          <p
            role="status"
            className={`text-[11px] font-medium ${
              expiryInfo.expired
                ? 'text-zinc-800 dark:text-zinc-200'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            {expiryInfo.expired
              ? `The saved session key expired at ${new Date(expiryInfo.expiresAt).toLocaleString()}. Enter it again to continue.`
              : `Saved session key expires at ${new Date(expiryInfo.expiresAt).toLocaleString()}.`}
          </p>
        </div>
      )}

      {/* Disclaimer */}
      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-1.5">
          <ShieldCheck size={12} className="text-zinc-500 dark:text-zinc-400 flex-shrink-0" />
          <span className="text-[10px] dark:text-text-muted text-gray-400">
            Your key is never sent to our servers. It's used directly from your browser.
          </span>
        </div>
        <Link
          to="/settings"
          className="text-[10px] font-medium text-zinc-900 dark:text-white hover:underline transition-colors whitespace-nowrap ml-2"
        >
          Manage keys →
        </Link>
      </div>

      {/* Warning if no key */}
      {!apiKey && (
        <div className="mt-2 px-2.5 py-1.5 bg-zinc-500/10 border border-zinc-500/20">
          <span className="text-[11px] text-zinc-600 dark:text-zinc-300 font-medium">
            Enter an API key to run this agent.
          </span>
        </div>
      )}

      {/* Gemini model fetch error */}
      {geminiError && (
        <div className="mt-2 px-2.5 py-1.5 bg-zinc-500/10 border border-zinc-500/20">
          <span className="text-[11px] text-zinc-600 dark:text-zinc-300 font-medium">
            {geminiError}
          </span>
        </div>
      )}

      {geminiModelUnavailable && (
        <div className="mt-2 px-2.5 py-1.5 bg-zinc-500/10 border border-zinc-500/20">
          <p role="status" className="text-[11px] text-zinc-600 dark:text-zinc-300 font-medium">
            {geminiModelLabel} is not available for this Gemini key. Choose another model.
          </p>
        </div>
      )}
    </div>
  )
}
