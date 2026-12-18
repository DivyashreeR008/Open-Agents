import { useState, useEffect, useId, useRef } from 'react'
import {
  X,
  Clock,
  Zap,
  ShieldCheck,
  Mail,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Sparkles,
  Key,
  Lock,
  ArrowRight,
  Layers,
} from 'lucide-react'
import { missingModalApiKeyMessage } from '../lib/apiKeyMessages'
import { SCHEDULE_PRESETS, createAutomation, updateAutomation } from '../lib/automationsService'
import {
  DEFAULT_MISSED_POLICY,
  MAX_CATCH_UP_RUNS,
  MISSED_RUN_POLICIES,
  normalizeMissedPolicy,
} from '../lib/missedRuns'
import { MODEL_MAP, getModelValidationError, getProviderModels } from '../lib/resolveAgentModel'
import { apiKeyFieldProps } from '../lib/apiKeyFieldProps'
import { useAgents } from '../lib/useAgents'
import { useProgressiveList } from '../lib/useProgressiveList'
import { getGlobalKeys } from '../lib/globalKeys'
import { useApiKey } from '../lib/useApiKey'
import { useDialogFocus } from '../hooks/useDialogFocus'

export default function CreateAutomationModal({
  isOpen,
  onClose,
  onSuccess,
  preselectedAgent = null,
  initialData = null, // for editing
}) {
  const { agents } = useAgents()
  const panelRef = useRef(null)
  const titleId = useId()
  const { apiKey: sharedKey, provider: sharedProvider } = useApiKey()
  const initialProvider =
    initialData?.provider ||
    (preselectedAgent?.provider && preselectedAgent.provider !== 'any'
      ? preselectedAgent.provider
      : 'openai')
  const [selectedAgentId, setSelectedAgentId] = useState(
    initialData?.agentId || preselectedAgent?.id || ''
  )
  const [name, setName] = useState(initialData?.name || '')
  const [schedule, setSchedule] = useState(initialData?.schedule || 'daily')
  const [missedPolicy, setMissedPolicy] = useState(
    initialData ? normalizeMissedPolicy(initialData.missedPolicy) : DEFAULT_MISSED_POLICY
  )
  const [provider, setProvider] = useState(initialProvider)
  const [selectedModel, setSelectedModel] = useState(initialData?.model || MODEL_MAP.openai)
  const modelsForProvider = getProviderModels(provider)
  const modelValidationError = getModelValidationError(provider, selectedModel)
  const savedKeyFor = (providerId) =>
    getGlobalKeys()[providerId] ||
    (!sharedProvider || sharedProvider === providerId ? sharedKey : '')
  const [apiKey, setApiKey] = useState(() => {
    if (initialData) return initialData.apiKey || ''
    return (
      getGlobalKeys()[initialProvider] ||
      (!sharedProvider || sharedProvider === initialProvider ? sharedKey : '')
    )
  })
  const [inputs, setInputs] = useState(initialData?.inputs || {})
  const [emailNotification, setEmailNotification] = useState(initialData?.emailNotification ?? true)
  const [notificationEmail, setNotificationEmail] = useState(initialData?.notificationEmail || '')
  const [optInEncryptedConsent, setOptInEncryptedConsent] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searchAgent, setSearchAgent] = useState('')
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('')

  // Default to the first agent once the shared list has loaded
  useEffect(() => {
    if (!selectedAgentId && agents.length > 0 && !preselectedAgent) {
      setSelectedAgentId(agents[0].id)
    }
  }, [agents, selectedAgentId, preselectedAgent])

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || preselectedAgent

  // Update defaults when agent changes
  useEffect(() => {
    if (selectedAgent && !initialData) {
      if (!name || name.endsWith('Automation') || name.endsWith('Autopilot')) {
        setName(`${selectedAgent.name} Autopilot`)
      }
      const initialInputs = {}
      selectedAgent.inputs?.forEach((inp) => {
        initialInputs[inp.id] = inp.defaultValue || (inp.type === 'multiselect' ? [] : '')
      })
      setInputs(initialInputs)

      const prov = selectedAgent.provider === 'any' ? 'openai' : selectedAgent.provider
      setProvider(prov)
      setSelectedModel(MODEL_MAP[prov] || MODEL_MAP.openai)
      if (!initialData) setApiKey(savedKeyFor(prov))
    }
  }, [selectedAgentId, selectedAgent])

  const handleInputChange = (id, val) => {
    setInputs((prev) => ({ ...prev, [id]: val }))
  }

  const handleToggleMultiselect = (id, opt, label) => {
    const cur = inputs[id] || []
    const willSelect = !cur.includes(opt)
    setInputs((prev) => {
      const prevList = prev[id] || []
      return {
        ...prev,
        [id]: prevList.includes(opt) ? prevList.filter((o) => o !== opt) : [...prevList, opt],
      }
    })
    setSelectionAnnouncement(
      `${opt} ${willSelect ? 'selected' : 'deselected'}${label ? ` for ${label}` : ''}.`
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!name.trim()) {
      setError('Please provide a name for this automation.')
      return
    }
    if (!selectedAgent) {
      setError('Please select an agent.')
      return
    }
    if (modelValidationError) {
      setError(modelValidationError)
      return
    }
    const hasSavedKeyForProvider = Boolean(
      initialData?.hasKey && initialData?.provider === provider
    )
    if (!apiKey.trim() && !hasSavedKeyForProvider) {
      setError(missingKeyMessage)
      return
    }
    if (!optInEncryptedConsent) {
      setError('Please opt-in to encrypted key storage to enable automated runs.')
      return
    }
    if (emailNotification && !notificationEmail.trim()) {
      setError('Please enter a recipient email for execution reports.')
      return
    }

    setLoading(true)
    try {
      if (initialData) {
        await updateAutomation(initialData.id, {
          name: name.trim(),
          schedule,
          missedPolicy,
          inputs,
          provider,
          model: selectedModel,
          apiKey: apiKey.trim() || undefined,
          emailNotification,
          notificationEmail: notificationEmail.trim(),
        })
      } else {
        await createAutomation({
          name: name.trim(),
          agentId: selectedAgent.id,
          agentName: selectedAgent.name,
          category: selectedAgent.category,
          provider,
          model: selectedModel,
          schedule,
          missedPolicy,
          inputs,
          systemPrompt: selectedAgent.systemPrompt,
          apiKey: apiKey.trim(),
          emailNotification,
          notificationEmail: notificationEmail.trim(),
        })
      }
      onSuccess?.()
      onClose()
    } catch (err) {
      setError(err.message || 'Failed to save automation')
    } finally {
      setLoading(false)
    }
  }

  const filteredAgents = agents.filter(
    (a) =>
      a.name.toLowerCase().includes(searchAgent.toLowerCase()) ||
      a.category.toLowerCase().includes(searchAgent.toLowerCase())
  )

  const {
    visibleItems: visibleAgents,
    hasMore,
    remaining,
    showMore,
    total: filteredCount,
  } = useProgressiveList(filteredAgents, { pageSize: 24, resetKey: searchAgent })

  // Dialog behaviour while open: focus moves in and stays in, Escape closes, focus goes back to
  // the control that opened it.
  useDialogFocus(panelRef, { active: isOpen, onClose })

  if (!isOpen) return null

  const providerLabel =
    { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google Gemini', openrouter: 'OpenRouter' }[
      provider
    ] || provider
  const missingKeyMessage = missingModalApiKeyMessage(providerLabel)
  const hasSavedKeyForProvider = Boolean(initialData?.hasKey && initialData?.provider === provider)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-md transition-opacity"
        aria-hidden="true"
        onClick={onClose}
      />

      {/* Modal Card */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-2xl my-8 shadow-pop border transition-colors dark:bg-[#111111] dark:border-border/80 bg-white border-gray-200 text-gray-900 dark:text-gray-100 overflow-hidden z-10"
      >
        {/* Header with Gradient Accent */}
        <div className="relative px-6 py-5 border-b dark:border-border/60 border-gray-100 bg-zinc-500/10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-zinc-500/20 flex items-center justify-center text-zinc-600 dark:text-zinc-300 ">
                <Clock size={20} className="animate-pulse" />
              </div>
              <div>
                <h2 id={titleId} className="text-lg font-bold flex items-center gap-2">
                  {initialData ? 'Edit Scheduled Automation' : 'Schedule AI Agent Autopilot'}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Recurring execution, device-encrypted keys & Resend email reports
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={initialData ? 'Close edit automation dialog' : 'Close schedule dialog'}
              className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-surface-hover transition-colors"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-6 max-h-[75vh] overflow-y-auto custom-scrollbar"
        >
          <p aria-live="polite" aria-atomic="true" className="sr-only">
            {selectionAnnouncement}
          </p>
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 p-3 text-xs bg-zinc-500/10 border border-zinc-500/20 text-zinc-500"
            >
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Automation Name & Agent Selector */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-300 mb-1.5">
                Automation Name
              </label>
              <input
                aria-label="Automation name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Daily Tech SEO Audit & Content Recommendations"
                className="w-full h-10 px-3.5 text-sm transition-colors dark:bg-surface-input dark:border-border dark:text-text-primary bg-gray-50 border border-gray-200 text-gray-900 focus:ring-2 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
              />
            </div>

            {!initialData && !preselectedAgent && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-300 mb-1.5">
                  Select AI Agent ({agents.length} available)
                </label>
                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Search agents by name or category..."
                    value={searchAgent}
                    onChange={(e) => setSearchAgent(e.target.value)}
                    aria-label="Search agents"
                    className="w-full h-9 px-3 text-xs dark:bg-surface-hover dark:border-border/60 bg-gray-100 border border-gray-200 outline-none"
                  />
                  <div
                    role="group"
                    aria-label="Select AI agent"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-1 border dark:border-border/60 border-gray-200"
                  >
                    {visibleAgents.map((a) => (
                      <button
                        type="button"
                        key={a.id}
                        aria-pressed={selectedAgentId === a.id}
                        onClick={() => {
                          setSelectedAgentId(a.id)
                          setSelectionAnnouncement(`Selected agent: ${a.name}.`)
                        }}
                        className={`p-2.5 text-left text-xs transition-colors border flex items-start justify-between gap-2
                          ${
                            selectedAgentId === a.id
                              ? 'border-zinc-900 dark:border-white bg-zinc-500/15 text-zinc-900 dark:text-white font-semibold '
                              : 'border-transparent dark:hover:bg-surface-hover hover:bg-gray-100 text-gray-700 dark:text-gray-300'
                          }`}
                      >
                        <div className="truncate">
                          <p className="font-medium truncate">{a.name}</p>
                          <span className="text-[10px] opacity-70">{a.category}</span>
                        </div>
                        {selectedAgentId === a.id && (
                          <CheckCircle2
                            size={14}
                            className="shrink-0 text-zinc-600 dark:text-zinc-300 mt-0.5"
                          />
                        )}
                      </button>
                    ))}
                    {filteredCount === 0 && (
                      <p className="sm:col-span-2 p-4 text-center text-xs text-gray-500 dark:text-gray-400">
                        No agents match “{searchAgent}”.
                      </p>
                    )}
                    {hasMore && (
                      <button
                        type="button"
                        onClick={showMore}
                        className="sm:col-span-2 p-2 text-center text-[11px] font-medium text-zinc-600 transition-colors hover:bg-gray-100 dark:text-text-secondary dark:hover:bg-surface-hover"
                      >
                        Show {Math.min(24, remaining)} more of {filteredCount}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {selectedAgent && (
              <div className="p-3.5 border dark:border-border/60 border-gray-200 dark:bg-surface-card/60 bg-gray-50 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 bg-zinc-500/20 flex items-center justify-center text-zinc-600 dark:text-zinc-300 shrink-0">
                    <Zap size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{selectedAgent.name}</p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                      {selectedAgent.description}
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-zinc-500/15 text-zinc-900 dark:text-white shrink-0 ml-2">
                  {selectedAgent.category}
                </span>
              </div>
            )}
          </div>

          {/* Section 2: Agent Dynamic Inputs */}
          {selectedAgent?.inputs?.length > 0 && (
            <div className="space-y-3 pt-2 border-t dark:border-border/60 border-gray-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-300">
                  Configured Inputs
                </label>
                <span className="text-[11px] text-gray-400">
                  These inputs will be fed on every recurring trigger
                </span>
              </div>

              <div className="space-y-3">
                {selectedAgent.inputs.map((inp) => (
                  <div key={inp.id} className="space-y-1">
                    <label className="text-xs font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1">
                      {inp.label}
                      {inp.required && <span className="text-zinc-400">*</span>}
                    </label>

                    {inp.type === 'textarea' || inp.type === 'code' ? (
                      <textarea
                        aria-label={inp.label}
                        rows={3}
                        value={inputs[inp.id] || ''}
                        onChange={(e) => handleInputChange(inp.id, e.target.value)}
                        placeholder={inp.placeholder || `Enter ${inp.label.toLowerCase()}...`}
                        className="w-full p-2.5 text-xs font-mono dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none focus:ring-1 focus:ring-zinc-500/40"
                      />
                    ) : inp.type === 'multiselect' ? (
                      <div
                        role="group"
                        aria-label={inp.label}
                        className="flex flex-wrap gap-1.5 pt-1"
                      >
                        {inp.options?.map((opt) => {
                          const isSel = (inputs[inp.id] || []).includes(opt)
                          return (
                            <button
                              type="button"
                              key={opt}
                              aria-pressed={isSel}
                              onClick={() => handleToggleMultiselect(inp.id, opt, inp.label)}
                              className={`px-2.5 py-1 text-xs font-medium border transition-colors ${
                                isSel
                                  ? 'bg-zinc-500/15 text-zinc-900 dark:text-white border-zinc-500/40 font-semibold'
                                  : 'dark:bg-surface-input dark:border-border border-gray-200 text-gray-600 dark:text-gray-400 hover:border-gray-400'
                              }`}
                            >
                              {isSel ? '✓ ' : ''}
                              {opt}
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <input
                        aria-label={inp.label}
                        type="text"
                        value={inputs[inp.id] || ''}
                        onChange={(e) => handleInputChange(inp.id, e.target.value)}
                        placeholder={inp.placeholder || `Enter ${inp.label.toLowerCase()}...`}
                        className="w-full h-9 px-3 text-xs dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none focus:ring-1 focus:ring-zinc-500/40"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 3: Schedule Recurrence */}
          <div className="space-y-2 pt-2 border-t dark:border-border/60 border-gray-100">
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-300">
              Recurring Autopilot Interval
            </label>
            <div
              role="group"
              aria-label="Recurring autopilot interval"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              {SCHEDULE_PRESETS.map((preset) => (
                <button
                  type="button"
                  key={preset.value}
                  aria-pressed={schedule === preset.value}
                  onClick={() => {
                    setSchedule(preset.value)
                    setSelectionAnnouncement(`Schedule set to ${preset.label}.`)
                  }}
                  className={`p-3 border text-left transition-colors relative
                    ${
                      schedule === preset.value
                        ? 'border-zinc-900 dark:border-white bg-zinc-500/10 dark:bg-zinc-500/15 text-zinc-900 dark:text-white font-semibold'
                        : 'border-gray-200 dark:border-border/80 dark:bg-surface-card bg-white text-gray-700 dark:text-gray-300 hover:border-zinc-400 dark:hover:border-zinc-400'
                    }`}
                >
                  <p className="text-xs font-bold">{preset.label}</p>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                    {preset.description}
                  </p>
                  <span className="inline-block mt-2 font-mono text-[9px] px-1.5 py-0.5 bg-black/10 dark:bg-white/10">
                    {preset.cron}
                  </span>
                </button>
              ))}
            </div>

            <div className="pt-3">
              <label
                htmlFor="missed-run-policy"
                className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-300 mb-1.5"
              >
                If runs are missed
              </label>
              <select
                id="missed-run-policy"
                value={missedPolicy}
                onChange={(e) => setMissedPolicy(e.target.value)}
                className="w-full h-10 px-3 text-xs font-medium dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none"
              >
                {MISSED_RUN_POLICIES.map((policy) => (
                  <option key={policy.value} value={policy.value}>
                    {policy.value === 'catch_up'
                      ? `Catch up (up to ${MAX_CATCH_UP_RUNS} runs)`
                      : policy.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1.5">
                {MISSED_RUN_POLICIES.find((p) => p.value === missedPolicy)?.description} Scheduled
                runs only happen while this app is open.
              </p>
            </div>
          </div>

          {/* Section 4: Model & Provider Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t dark:border-border/60 border-gray-100">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-300 mb-1.5">
                Model Provider
              </label>
              <select
                aria-label="Model provider"
                value={provider}
                onChange={(e) => {
                  const nextProvider = e.target.value
                  setProvider(nextProvider)
                  setSelectedModel(MODEL_MAP[nextProvider] || MODEL_MAP.openai)
                  setApiKey(initialData ? '' : savedKeyFor(nextProvider))
                  setError('')
                }}
                className="w-full h-10 px-3 text-xs font-medium dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none"
              >
                <option value="openai">OpenAI (GPT-4o, o3-mini)</option>
                <option value="anthropic">Anthropic (Claude 3.5 Sonnet)</option>
                <option value="gemini">Google Gemini (Gemini 1.5 Pro / Flash)</option>
                <option value="openrouter">OpenRouter (DeepSeek / Llama 3)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-300 mb-1.5">
                Model
              </label>
              <select
                aria-label="Model"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                aria-invalid={modelValidationError ? 'true' : undefined}
                aria-describedby={modelValidationError ? 'automation-model-error' : undefined}
                className="w-full h-10 px-3 text-xs font-medium dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none"
              >
                {modelValidationError &&
                  !modelsForProvider.some((model) => model.value === selectedModel) && (
                    <option value={selectedModel}>{selectedModel} (unsupported)</option>
                  )}
                {modelsForProvider.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              {modelValidationError && (
                <p
                  id="automation-model-error"
                  role="alert"
                  className="mt-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300"
                >
                  {modelValidationError}
                </p>
              )}
            </div>
          </div>

          {/* Section 5: device-bound encrypted key storage */}
          <div className="p-4 border dark:border-zinc-500/30 border-zinc-200 bg-zinc-500/5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-zinc-500" />
                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Device-encrypted {providerLabel} Key
                </span>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 bg-zinc-500/20 text-zinc-400">
                AES-GCM Protected
              </span>
            </div>

            <div className="relative">
              <input
                aria-label={`${provider} API key`}
                type="password"
                {...apiKeyFieldProps(`automation-api-key-${provider}`)}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  hasSavedKeyForProvider
                    ? '•••••••••••••••• (Key saved and encrypted)'
                    : `Enter ${provider} API Key...`
                }
                className="w-full h-10 pl-9 pr-3 text-xs font-mono dark:bg-[#0A0A0A] dark:border-border bg-white border border-gray-200 outline-none focus:ring-1 focus:ring-zinc-500/40"
              />
              <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>

            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {hasSavedKeyForProvider
                ? `A saved ${providerLabel} key will be reused for this automation.`
                : apiKey.trim()
                  ? `This automation will use the ${providerLabel} key shown above.`
                  : missingKeyMessage}
            </p>

            <label className="flex items-start gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={optInEncryptedConsent}
                onChange={(e) => setOptInEncryptedConsent(e.target.checked)}
                className="mt-0.5 border-gray-300 accent-zinc-500 focus:ring-zinc-500/40"
              />
              <span className="text-[11px] text-gray-600 dark:text-gray-400 leading-tight">
                <strong>Explicit Opt-in Consent:</strong> I authorize encrypting this key with a
                non-extractable key held by this browser profile. The encrypted value stays on this
                device and can be used for scheduled runs. This protects copied storage data, but
                not scripts or people controlling this browser profile.
              </span>
            </label>
          </div>

          {/* Section 6: Resend Email Notification */}
          <div className="p-4 border dark:border-border/70 border-gray-200 dark:bg-surface-card/60 bg-gray-50 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail size={16} className="text-zinc-500" />
                <span className="text-xs font-bold">Resend Email Notifications</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Send email reports with Resend"
                  checked={emailNotification}
                  onChange={(e) => setEmailNotification(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:h-4 after:w-4 after:transition-all dark:border-gray-600 peer-checked:bg-zinc-900 dark:peer-checked:bg-white"></div>
              </label>
            </div>

            {emailNotification && (
              <div className="animate-fade-in space-y-1">
                <label className="block text-[11px] text-gray-500 dark:text-gray-400">
                  Recipient Email Address
                </label>
                <input
                  aria-label="Recipient email address"
                  type="email"
                  value={notificationEmail}
                  onChange={(e) => setNotificationEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full h-9 px-3 text-xs dark:bg-surface-input dark:border-border bg-white border border-gray-200 outline-none focus:ring-1 focus:ring-zinc-500/40"
                />
                <p className="text-[10px] text-gray-400">
                  Formatted execution markdown reports and run diagnostics will be sent directly to
                  your inbox upon execution.
                </p>
              </div>
            )}
          </div>

          {/* Submit & Cancel Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t dark:border-border/60 border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-surface-hover transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || Boolean(modelValidationError)}
              className="px-6 py-2.5 text-xs font-bold text-white bg-zinc-500 hover:bg-zinc-400 shadow-panel transition-colors flex items-center gap-2"
            >
              {loading ? (
                <span>Saving Automation...</span>
              ) : (
                <>
                  <span>{initialData ? 'Save Changes' : 'Activate Autopilot'}</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
