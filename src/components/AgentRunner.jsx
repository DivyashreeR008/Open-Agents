import { useState, useEffect, useRef, useCallback } from 'react'
import { MISSING_API_KEY_MESSAGE } from '../lib/apiKeyMessages'
import { recordAnalyticsRun } from '../lib/useAnalytics'
import { useNavigate, Link } from 'react-router-dom'
import CustomSelect from './CustomSelect'
import {
  Loader2,
  RotateCcw,
  Clock,
  Zap,
  StopCircle,
  ChevronDown,
  ChevronRight,
  Sparkles,
  RotateCw,
  GitBranch,
  Trash2,
  CalendarClock,
  Layers,
  History,
  AlertTriangle,
  Copy,
  Check,
} from 'lucide-react'
import { resolveAgentIcon } from '../lib/agentIcons'
import ApiKeyBar from './ApiKeyBar'
import ApiKeyInfo from './ApiKeyInfo'
import OutputRenderer from './OutputRenderer'
import ErrorCard from './ErrorCard'
import CharCounter from './CharCounter'
import TokenCounter from './TokenCounter'
import CostEstimator from './CostEstimator'
import { useSessionSpend } from '../lib/useSessionSpend'
import VoiceInput from './VoiceInput'
import SuggestedChainPills from './SuggestedChainPills'
import RunRating from './RunRating'
import BatchModeRunner from './BatchModeRunner'
import ErrorBoundary from './ErrorBoundary'
import AgentPreviewPanel from './AgentPreviewPanel'
import PromptHistoryPanel from './PromptHistoryPanel'
import { usePromptHistory } from '../lib/usePromptHistory'
import { detectPromptSensitivity, PROMPT_HISTORY_PRIVACY_NOTE } from '../lib/promptPrivacy'
import ScheduleAgentModal from './ScheduleAgentModal'
import { useScheduler } from '../lib/useScheduler'
import { useApiKey } from '../lib/useApiKey'
import { streamAgent } from '../lib/llmAdapter'
import { analyseModels } from '../lib/modelAnalyser'
import { useHistory } from '../lib/useHistory'
import AgentActivity from './AgentActivity'
import {
  resolveAgentModel,
  MODEL_MAP,
  getModelValidationError,
  getProviderModels,
} from '../lib/resolveAgentModel'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { useTimedState } from '../lib/useTimedState'
import { useOnlineStatus } from '../lib/useOnlineStatus'

const providerLabels = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  any: 'Any',
}

const LOADING_MESSAGES = [
  'Working on your request...',
  'Consulting the model...',
  'Processing your inputs...',
  'Generating output...',
  'Refining the response...',
  'Almost done, hold tight...',
  'Finalizing output...',
  'Wrapping up...',
]

const MAX_CHAR_LIMIT = 4000 // Character cap configuration

export const AGENT_RUNNER_PROMPT_HISTORY_LABEL = 'Prompt history and favorites'
export const AGENT_RUNNER_CLEAR_LABEL = 'Clear chat'

export default function AgentRunner({ agent }) {
  const { isOffline } = useOnlineStatus()
  const { provider, setProvider, apiKey, setApiKey, saveForSession, setSaveForSession } =
    useApiKey()
  const resolvedProvider = agent.provider === 'any' ? provider : agent.provider

  const { saveRun } = useHistory()
  const navigate = useNavigate()

  const [copied, setCopied] = useTimedState(false)
  const [inputs, setInputs] = useState({})
  const [output, setOutput] = useState(null)
  const [streamingOutput, setStreamingOutput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [duration, setDuration] = useState(null)
  const [lastRunId, setLastRunId] = useState(null)
  const [selectedModel, setSelectedModel] = useState(
    MODEL_MAP[resolvedProvider] || MODEL_MAP.openai
  )
  const modelValidationError = getModelValidationError(resolvedProvider, selectedModel)
  const [versionHistory, setVersionHistory] = useState([])
  const [playgroundOpen, setPlaygroundOpen] = useState(false)
  const [customPrompt, setCustomPrompt] = useState(agent.systemPrompt)
  const [lastRunSystemPrompt, setLastRunSystemPrompt] = useState('')
  const [lastRunUserMessage, setLastRunUserMessage] = useState('')
  const [msgIndex, setMsgIndex] = useState(0)
  const [analyserOpen, setAnalyserOpen] = useState(false)
  const [modelRecommendation, setModelRecommendation] = useState(null)
  const [analyserLoading, setAnalyserLoading] = useState(false)
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [showModelSwitcher, setShowModelSwitcher] = useState(false)
  const [historyPanelOpen, setHistoryPanelOpen] = useState(false)
  const [historyNotice, setHistoryNotice] = useState(null)
  const [pasteNotice, setPasteNotice] = useState('')
  const [promptSaveStatus, setPromptSaveStatus] = useState('')
  const [sensitiveSave, setSensitiveSave] = useState(null)
  const [viewMode, setViewMode] = useState('code')
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('')
  const { savePrompt } = usePromptHistory()
  const { addJob } = useScheduler({ autoRun: false })
  const { addRun } = useSessionSpend()

  const isPromptModified = customPrompt !== agent.systemPrompt
  const abortControllerRef = useRef(null)
  // Identifies the current run. streamAgent() resolves (rather than rejects)
  // when aborted, so a cancelled run's continuation looks identical to a
  // finished one. Every run captures the id it started with and must discard
  // its results if the id has since changed (cleared, superseded, unmounted).
  const runIdRef = useRef(0)
  const textareaRefs = useRef({})
  const apiKeyInputRef = useRef(null)

  // Abort the in-flight request AND invalidate the run that owns it.
  const cancelActiveRun = () => {
    runIdRef.current += 1
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
  }

  // Copy the current system prompt.
  const handleCopyPrompt = async () => {
    if (!customPrompt.trim()) return

    try {
      await navigator.clipboard.writeText(customPrompt)
      setCopied(true, 1500)
    } catch (error) {
      console.error('Failed to copy system prompt:', error)
    }
  }

  // Leaving the page mid-stream must stop the (billed) request and must not
  // write history/analytics for a run the user walked away from.
  useEffect(() => cancelActiveRun, [])

  useKeyboardShortcuts({
    'Control+Enter': () => {
      if (batchMode) return
      if (canRun() && !loading && !isOffline) handleRun()
    },
    Escape: () => {
      handleClear()
      setPlaygroundOpen(false)
    },
  })

  useEffect(() => {
    setSelectedModel(MODEL_MAP[resolvedProvider] || MODEL_MAP.openai)
  }, [resolvedProvider])

  useEffect(() => {
    cancelActiveRun()
    setLoading(false)
    setOutput(null)
    setStreamingOutput('')
    setIsStreaming(false)
    setError(null)
    setDuration(null)
    setCustomPrompt(agent.systemPrompt)
    setPlaygroundOpen(false)
    setBatchMode(false)
    setPasteNotice('')
    setPromptSaveStatus('')
    setSensitiveSave(null)

    const defaults = {}
    agent.inputs.forEach((input) => {
      if (input.defaultValue !== undefined) {
        defaults[input.id] = input.defaultValue
      } else if (input.type === 'multiselect') {
        defaults[input.id] = []
      } else {
        defaults[input.id] = ''
      }
    })
    setInputs(defaults)

    if (agent.provider !== 'any') {
      setProvider(agent.provider)
    } else if (agent.defaultProvider) {
      setProvider(agent.defaultProvider)
    }
  }, [agent.id])

  useEffect(() => {
    if (!loading || isStreaming) return
    const interval = setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % LOADING_MESSAGES.length)
    }, 2500)
    return () => clearInterval(interval)
  }, [loading, isStreaming])

  const updateInput = (id, value) => {
    setInputs((prev) => ({ ...prev, [id]: value }))
  }

  // Finds the first free-text style input (textarea/text/code) with content,
  // used as the "prompt" for saving to / reusing from Prompt History.
  const getPrimaryPromptInput = () => {
    return agent.inputs.find(
      (i) => ['textarea', 'text', 'code'].includes(i.type) && (inputs[i.id] || '').trim()
    )
  }

  const handlePromptPaste = () => {
    setPasteNotice(
      'Pasted text stays in this input. Prompt History only records it if you click Save Prompt, and saved prompts remain in this browser until you delete or clear them.'
    )
  }

  const handleSavePrompt = () => {
    const primary = getPrimaryPromptInput()
    if (!primary) return
    const text = inputs[primary.id]
    const sensitivity = detectPromptSensitivity(text)
    setPasteNotice('')
    if (sensitivity.sensitive) {
      setSensitiveSave({ findings: sensitivity.findings })
      setPromptSaveStatus('')
      return
    }
    setSensitiveSave(null)
    savePrompt({
      text,
      agentId: agent.id,
      agentName: agent.name,
    })
    setPromptSaveStatus('Prompt saved to Prompt History in this browser.')
  }

  const handleSaveRedactedPrompt = () => {
    const primary = getPrimaryPromptInput()
    if (!primary) {
      setSensitiveSave(null)
      return
    }
    const saved = savePrompt({
      text: inputs[primary.id],
      agentId: agent.id,
      agentName: agent.name,
      redactSecrets: true,
    })
    setSensitiveSave(null)
    setPromptSaveStatus(
      saved?.redacted
        ? 'Saved to Prompt History with recognized sensitive values redacted.'
        : 'Saved to Prompt History.'
    )
  }

  const handleSaveSensitiveAnyway = () => {
    const primary = getPrimaryPromptInput()
    if (!primary) {
      setSensitiveSave(null)
      return
    }
    savePrompt({
      text: inputs[primary.id],
      agentId: agent.id,
      agentName: agent.name,
    })
    setSensitiveSave(null)
    setPromptSaveStatus(
      'Saved to Prompt History as entered, including the possible sensitive data.'
    )
  }

  const handleCancelSensitiveSave = () => {
    setSensitiveSave(null)
    setPromptSaveStatus('Prompt was not added to Prompt History.')
  }

  const handleUsePrompt = (text) => {
    const primary = agent.inputs.find((i) => ['textarea', 'text', 'code'].includes(i.type))
    if (!primary) return
    updateInput(primary.id, text)
  }

  const getWordCount = (text) => {
    if (!text) return 0
    return text.trim().split(/\s+/).filter(Boolean).length
  }

  const toggleMultiselect = (id, option, label) => {
    const current = inputs[id] || []
    const willSelect = !current.includes(option)
    setInputs((prev) => {
      const prevList = prev[id] || []
      return {
        ...prev,
        [id]: prevList.includes(option)
          ? prevList.filter((o) => o !== option)
          : [...prevList, option],
      }
    })
    setSelectionAnnouncement(
      `${option} ${willSelect ? 'selected' : 'deselected'}${label ? ` for ${label}` : ''}.`
    )
  }

  const buildUserMessage = () => {
    const parts = []
    agent.inputs.forEach((input) => {
      const val = inputs[input.id]
      if (!val || (Array.isArray(val) && val.length === 0)) return

      const sanitizedVal = typeof val === 'string' ? val.trim() : val
      if (sanitizedVal === '') return

      parts.push(
        Array.isArray(sanitizedVal)
          ? `${input.label}: ${sanitizedVal.join(', ')}`
          : `${input.label}: ${sanitizedVal}`
      )
    })

    return parts
      .join('\n\n')
      .trim()
      .replace(/\n{3,}/g, '\n\n')
  }

  const canRun = () => {
    if (modelValidationError) return false
    if (!apiKey) return false
    return hasRequiredInputs()
  }

  const hasRequiredInputs = () => {
    return agent.inputs
      .filter((i) => i.required)
      .every((i) => {
        const v = inputs[i.id]
        if (Array.isArray(v)) return v.length > 0
        return v && v.trim() !== ''
      })
  }

  const hasInputContent = () => {
    if (output || streamingOutput || error) return true
    return agent.inputs.some((input) => {
      const v = inputs[input.id]
      if (Array.isArray(v)) return v.length > 0
      return v && v !== (input.defaultValue ?? '')
    })
  }

  const handleChunk = useCallback((chunk) => {
    setStreamingOutput((prev) => prev + chunk)
    setIsStreaming(true)
  }, [])

  const handleRun = async () => {
    // Reject an unknown explicit model before anything is sent to a provider.
    if (modelValidationError) return

    setLoading(true)
    setError(null)
    setOutput(null)
    setStreamingOutput('')
    setIsStreaming(false)
    setDuration(null)
    setLastRunId(null)
    setMsgIndex(0)
    setHistoryNotice(null)

    const sensitiveInput = agent.inputs.find(
      (input) =>
        ['textarea', 'text', 'code'].includes(input.type) &&
        detectPromptSensitivity(inputs[input.id]).sensitive
    )
    if (sensitiveInput) {
      setPromptSaveStatus(
        'Possible sensitive data was detected in this prompt. Prompts are not added to Prompt History automatically; if you save it, you can redact recognized values or leave it out of history.'
      )
    }

    setVersionHistory((prevHistory) => [
      {
        versionNumber: prevHistory.length + 1,
        timestamp: new Date().toLocaleTimeString(),
        configSnapshot: { ...inputs },
      },
      ...prevHistory,
    ])

    setLastRunSystemPrompt(customPrompt)
    setLastRunUserMessage(buildUserMessage())

    // Supersede any run still winding down (e.g. one that was just stopped)
    // and give this run an identity so stale completions can be recognised.
    cancelActiveRun()
    const runId = runIdRef.current
    const isCurrentRun = () => runIdRef.current === runId

    const controller = new AbortController()
    abortControllerRef.current = controller
    try {
      const actualProvider = resolvedProvider
      const model = resolveAgentModel(agent, actualProvider, selectedModel)

      const result = await streamAgent({
        provider: actualProvider,
        model,
        apiKey,
        systemPrompt: customPrompt,
        userMessage: buildUserMessage(),
        onChunk: (chunk) => {
          if (isCurrentRun()) handleChunk(chunk)
        },
        signal: controller.signal,
      })

      // Cleared / superseded / unmounted while streaming: discard everything.
      // (Stop is different: it doesn't invalidate the run, so its partial
      // output is committed below exactly as before.)
      if (!isCurrentRun()) return

      setOutput(result.content)
      setStreamingOutput('')
      setIsStreaming(false)
      setDuration(result.duration)

      // Use the token counts the provider reported. Only when it reported
      // none, estimate them (about 4 characters per token) and say so.
      const usage = result.usage
        ? { ...result.usage, source: 'reported' }
        : {
            inputTokens: Math.max(
              1,
              Math.round((customPrompt.length + buildUserMessage().length) / 4)
            ),
            outputTokens: Math.max(1, Math.round(result.content.length / 4)),
            source: 'estimated',
          }

      addRun({
        model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        inputCost: null,
        outputCost: null,
        usageSource: usage.source,
      })

      const outputRunId = `${agent.id}_${Date.now()}`

      const historyResult = saveRun({
        runId: outputRunId,
        agentId: agent.id,
        agentName: agent.name,
        inputs: { ...inputs },
        output: result.content,
        provider: actualProvider,
        usage,
      })
      if (historyResult.ok === false) {
        setHistoryNotice(
          'This run finished, but browser storage is full or unavailable, so it was not added to Recent runs. Free space or leave private browsing, then run it again to save it.'
        )
      } else if (historyResult.pruned) {
        setHistoryNotice(
          'This run was saved, but older Recent runs were removed to keep history within its storage limit.'
        )
      }

      setLastRunId(outputRunId)

      recordAnalyticsRun({
        runId: outputRunId,
        agentId: agent.id,
        agentName: agent.name,
        category: agent.category,
        provider: actualProvider,
        model,
        duration: result.duration,
      })
    } catch (err) {
      if (!isCurrentRun()) return
      if (err.name !== 'AbortError') {
        // An error mid-stream must not leave the "Streaming...." panel stuck on.
        setIsStreaming(false)
        setStreamingOutput('')
        if (err && err.type === 'invalid_api_key') {
          setError(err)
        } else {
          setError({ type: 'generic', message: err.message })
        }
      }
    } finally {
      // Only the owning run may touch shared state; a stale run's late
      // cleanup must not null the controller / loading flag of a newer run.
      if (isCurrentRun()) {
        setLoading(false)
        abortControllerRef.current = null
      }
    }
  }

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
    setOutput(streamingOutput)
    setStreamingOutput('')
    setIsStreaming(false)
    setLoading(false)
  }

  const handleClear = () => {
    // Cancel *and invalidate* the in-flight run so its late completion cannot
    // resurrect the output we are about to discard.
    cancelActiveRun()
    setLoading(false)
    setOutput(null)
    setStreamingOutput('')
    setIsStreaming(false)
    setError(null)
    setDuration(null)

    const defaults = {}
    agent.inputs.forEach((input) => {
      if (input.defaultValue !== undefined) {
        defaults[input.id] = input.defaultValue
      } else if (input.type === 'multiselect') {
        defaults[input.id] = []
      } else {
        defaults[input.id] = ''
      }
    })
    setInputs(defaults)
  }

  const focusApiKeyInput = () => {
    const input = apiKeyInputRef.current
    if (!input) return

    input.focus()
    input.select?.()
    input.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }

  const handleFillExample = () => {
    if (!agent.exampleInputs) return
    setInputs((prev) => ({ ...prev, ...agent.exampleInputs }))
  }

  const handleAnalyseModels = async () => {
    if (!apiKey) return
    setAnalyserLoading(true)
    setModelRecommendation(null)
    try {
      const result = await analyseModels(agent, apiKey, provider)
      setModelRecommendation(result)
    } catch (err) {
      setModelRecommendation('Failed to analyse models. Please try again.')
    } finally {
      setAnalyserLoading(false)
    }
  }

  const handleSendToWorkflow = () => {
    navigate('/workflows/build', {
      state: {
        preselectedAgents: [agent.id],
        preFilledOutput: output,
      },
    })
  }

  const IconComponent = resolveAgentIcon(agent.icon)
  const supportsBatchMode = agent.inputs.some((i) => ['text', 'textarea', 'code'].includes(i.type))

  return (
    <div className="max-w-3xl mx-auto animate-fade-in">
      {/* Breadcrumb */}
      <Link
        to="/agents"
        className="inline-flex items-center gap-2 mb-5 h-8 px-3 bg-zinc-50 dark:bg-zinc-500/10 border border-zinc-200 dark:border-zinc-500/25 text-sm font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-500/20 transition-colors duration-200"
      >
        ← All Agents
      </Link>

      <div className="mt-2 mb-6 p-4 border bg-gray-50 dark:bg-zinc-900 dark:border-zinc-800 text-gray-900 dark:text-gray-100">
        <h3 className="text-xl font-bold tracking-tight mb-3 text-zinc-900 dark:text-white">
          Version History
        </h3>
        {versionHistory.length === 0 ? (
          <p className="text-gray-500 text-sm dark:text-gray-400">
            No versions saved yet. Click "Run" to create one.
          </p>
        ) : (
          <ul className="space-y-2">
            {versionHistory.map((v) => (
              <li
                key={v.versionNumber}
                className="flex justify-between items-center p-2 bg-white dark:bg-zinc-800 text-sm"
              >
                <div>
                  <span className="font-medium text-zinc-600 dark:text-zinc-400">
                    Version {v.versionNumber}
                  </span>
                  <span className="text-gray-400 dark:text-gray-500 text-xs ml-2">
                    ({v.timestamp})
                  </span>
                </div>
                <button
                  onClick={() => setInputs(v.configSnapshot)}
                  className="px-2 py-1 text-xs bg-gray-200 dark:bg-zinc-700 hover:bg-zinc-600 dark:hover:bg-zinc-500 hover:text-black transition"
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Agent Header */}
      <div className="flex items-start gap-4 mb-5">
        <div className="w-12 h-12 bg-zinc-500/10 flex items-center justify-center flex-shrink-0">
          <IconComponent size={24} className="text-zinc-900 dark:text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary [overflow-wrap:anywhere]">
              {agent.name}
            </h1>
            <span className="max-w-full break-words text-[10px] font-medium px-2 py-0.5 dark:bg-surface-input dark:text-text-muted dark:border-border bg-gray-100 text-gray-500 border border-gray-200">
              {agent.category}
            </span>
            <span className="max-w-full [overflow-wrap:anywhere] text-[10px] font-medium px-2 py-0.5 bg-zinc-500/10 text-zinc-900 dark:text-white border border-zinc-500/20">
              {providerLabels[agent.provider] || agent.provider}
            </span>
          </div>
          <p className="text-xs dark:text-text-secondary text-gray-500 [overflow-wrap:anywhere]">
            {agent.description}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setHistoryPanelOpen(true)}
            title={AGENT_RUNNER_PROMPT_HISTORY_LABEL}
            aria-label={AGENT_RUNNER_PROMPT_HISTORY_LABEL}
            className="p-2 dark:text-text-muted text-gray-500 hover:text-black dark:hover:text-white hover:bg-zinc-500/10 transition-colors"
          >
            <History size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hasInputContent()}
            title={AGENT_RUNNER_CLEAR_LABEL}
            aria-label={AGENT_RUNNER_CLEAR_LABEL}
            className="p-2 dark:text-text-muted text-gray-500 hover:text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Code / Preview Toggle */}
      <div
        role="group"
        aria-label="View mode"
        className="flex items-center gap-1 mb-4 p-1 w-fit dark:bg-surface-input bg-gray-100 border dark:border-border border-gray-200"
      >
        <button
          type="button"
          aria-pressed={viewMode === 'code'}
          onClick={() => {
            setViewMode('code')
            setSelectionAnnouncement('Code view selected.')
          }}
          className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
            viewMode === 'code'
              ? 'bg-black dark:bg-white text-white dark:text-black '
              : 'dark:text-text-secondary text-gray-500 hover:dark:text-text-primary hover:text-gray-900'
          }`}
        >
          Code
        </button>
        <button
          type="button"
          aria-pressed={viewMode === 'preview'}
          onClick={() => {
            setViewMode('preview')
            setSelectionAnnouncement('Preview view selected.')
          }}
          className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
            viewMode === 'preview'
              ? 'bg-black dark:bg-white text-white dark:text-black '
              : 'dark:text-text-secondary text-gray-500 hover:dark:text-text-primary hover:text-gray-900'
          }`}
        >
          Preview
        </button>
      </div>
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {selectionAnnouncement}
      </p>

      {viewMode === 'preview' ? (
        <AgentPreviewPanel agent={agent} />
      ) : (
        <>
          {/* API Key Bar */}
          <ApiKeyBar
            provider={provider}
            setProvider={setProvider}
            apiKey={apiKey}
            setApiKey={setApiKey}
            saveForSession={saveForSession}
            setSaveForSession={setSaveForSession}
            agentProvider={agent.provider}
            model={selectedModel}
            setModel={setSelectedModel}
            apiKeyInputRef={apiKeyInputRef}
          />

          {modelValidationError && (
            <div
              id="model-selection-error"
              role="alert"
              className="mb-4 flex items-start gap-2 border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>{modelValidationError}</p>
            </div>
          )}

          {supportsBatchMode && (
            <div className="flex items-center gap-2 mb-4">
              <button
                type="button"
                aria-pressed={batchMode}
                onClick={() => {
                  const next = !batchMode
                  setBatchMode(next)
                  setSelectionAnnouncement(next ? 'Batch mode enabled.' : 'Batch mode exited.')
                }}
                title="Run this agent across multiple inputs at once"
                className={`flex items-center gap-2 h-8 px-3 text-sm font-semibold
              transition-colors duration-200
                ${
                  batchMode
                    ? 'bg-zinc-400 text-black hover:bg-zinc-300 shadow-panel border border-zinc-500/30'
                    : 'bg-white dark:bg-surface-card border border-gray-200 dark:border-border text-gray-700 dark:text-text-primary hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                <Layers size={16} />
                {batchMode ? 'Exit Batch Mode' : 'Batch Mode'}
              </button>
            </div>
          )}

          {batchMode ? (
            <div className="mb-6">
              <BatchModeRunner
                agent={agent}
                provider={agent.provider === 'any' ? provider : agent.provider}
                apiKey={apiKey}
                selectedModel={selectedModel}
                systemPrompt={customPrompt}
              />
            </div>
          ) : (
            <>
              {/* Input Form */}
              <div className="space-y-3 mb-4">
                {agent.inputs.map((input) => (
                  <div key={input.id}>
                    <label className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1.5">
                      {input.label}
                      {input.required && (
                        <span className="text-zinc-900 dark:text-white ml-0.5">*</span>
                      )}
                    </label>

                    {input.type === 'text' && (
                      <div className="relative">
                        <input
                          aria-label={input.label}
                          type="text"
                          value={inputs[input.id] || ''}
                          onChange={(e) => updateInput(input.id, e.target.value)}
                          onPaste={handlePromptPaste}
                          placeholder={input.placeholder}
                          className="w-full h-9 pl-3 pr-10 text-sm transition-colors dark:bg-surface-input dark:border-border dark:text-text-primary dark:placeholder:text-text-muted bg-gray-50 border border-gray-200 text-gray-900 placeholder:dark:text-text-muted text-gray-500 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
                        />
                        <VoiceInput
                          value={inputs[input.id] || ''}
                          onChange={(v) => updateInput(input.id, v)}
                          className="top-1/2 -translate-y-1/2 right-1.5"
                        />
                      </div>
                    )}

                    {input.type === 'textarea' && (
                      <div className="relative flex flex-col gap-1">
                        <textarea
                          aria-label={input.label}
                          ref={(el) => {
                            textareaRefs.current[input.id] = el
                          }}
                          value={inputs[input.id] || ''}
                          onChange={(e) => {
                            if (e.target.value.length <= MAX_CHAR_LIMIT) {
                              updateInput(input.id, e.target.value)

                              e.target.style.height = 'auto'
                              e.target.style.height = `${e.target.scrollHeight}px`
                            }
                          }}
                          onPaste={handlePromptPaste}
                          placeholder={input.placeholder}
                          rows={4}
                          maxLength={MAX_CHAR_LIMIT}
                          className="w-full pl-3 pr-10 py-2 text-sm transition-colors resize-none overflow-hidden dark:bg-surface-input dark:border-border dark:text-text-primary dark:placeholder:text-text-muted bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
                        />
                        <VoiceInput
                          value={inputs[input.id] || ''}
                          onChange={(v) => {
                            if (v.length <= MAX_CHAR_LIMIT) updateInput(input.id, v)
                          }}
                          className="top-2 right-2"
                        />

                        {/* Dynamic Live Counter Metric Footer Grid */}
                        <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 px-1 text-[11px] text-gray-400 dark:text-text-muted mt-1.5 w-full">
                          <div className="flex flex-wrap items-center gap-2 font-medium">
                            <span>📝 Words: {getWordCount(inputs[input.id])}</span>
                            <TokenCounter
                              value={inputs[input.id] || ''}
                              modelId={selectedModel}
                              scope="this input"
                            />
                          </div>
                          <span className="flex items-center gap-1 self-end">
                            <span
                              className={
                                inputs[input.id]?.length >= MAX_CHAR_LIMIT
                                  ? 'text-zinc-500 font-semibold'
                                  : ''
                              }
                            >
                              {inputs[input.id]?.length || 0} / {MAX_CHAR_LIMIT} characters
                            </span>
                            <span
                              aria-live="polite"
                              className="font-medium text-zinc-500 dark:text-zinc-300"
                            >
                              {inputs[input.id]?.length >= MAX_CHAR_LIMIT ? 'Limit reached' : ''}
                            </span>
                          </span>
                        </div>
                      </div>
                    )}

                    {input.type === 'code' && (
                      <div className="relative">
                        <textarea
                          aria-label={input.label}
                          value={inputs[input.id] || ''}
                          onChange={(e) => {
                            if (e.target.value.length <= MAX_CHAR_LIMIT) {
                              updateInput(input.id, e.target.value)
                            }
                          }}
                          onPaste={handlePromptPaste}
                          placeholder={input.placeholder}
                          rows={8}
                          maxLength={MAX_CHAR_LIMIT}
                          className="w-full pl-3 pr-10 py-2 text-xs font-mono transition-colors resize-y leading-relaxed dark:bg-[#0A0A0A] dark:border-border dark:text-zinc-300 dark:placeholder:text-text-muted bg-gray-900 border border-gray-700 text-zinc-400 placeholder:text-gray-500 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
                          spellCheck={false}
                        />
                        <VoiceInput
                          value={inputs[input.id] || ''}
                          onChange={(v) => {
                            if (v.length <= MAX_CHAR_LIMIT) updateInput(input.id, v)
                          }}
                          className="top-2 right-2"
                        />
                        <div className="flex items-center gap-3 mt-1">
                          <CharCounter
                            value={inputs[input.id] || ''}
                            maxLength={MAX_CHAR_LIMIT}
                            showLimit
                          />
                          <TokenCounter
                            value={inputs[input.id] || ''}
                            modelId={selectedModel}
                            scope="this input"
                          />
                        </div>
                      </div>
                    )}

                    {input.type === 'select' && (
                      <CustomSelect
                        label={input.label}
                        value={inputs[input.id] || input.defaultValue || ''}
                        onChange={(val) => updateInput(input.id, val)}
                        options={input.options || []}
                        className="w-full sm:w-64"
                        triggerClassName="h-9"
                      />
                    )}

                    {input.type === 'multiselect' && (
                      <div role="group" aria-label={input.label} className="flex flex-wrap gap-2">
                        {input.options?.map((opt) => {
                          const selected = (inputs[input.id] || []).includes(opt)
                          return (
                            <button
                              key={opt}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleMultiselect(input.id, opt, input.label)}
                              className={`px-3 py-1.5 text-xs font-medium transition-colors border
                        ${
                          selected
                            ? 'bg-zinc-900/10 text-zinc-900 border-zinc-900 dark:bg-white/10 dark:text-white dark:border-white'
                            : 'dark:bg-surface-input dark:text-text-secondary dark:border-border dark:hover:border-zinc-400 bg-gray-50 text-gray-500 border-gray-200 hover:border-zinc-400/60'
                        }`}
                            >
                              {selected && '✓ '}
                              {opt}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Suggested workflow chain pills */}
              <SuggestedChainPills agent={agent} />

              <div className="mb-4 flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleFillExample}
                  className="inline-flex items-center gap-2 px-3 py-1.5 bg-zinc-500/10 text-zinc-900 dark:text-white font-semibold border border-zinc-500/20 hover:bg-zinc-500/20 hover:border-zinc-400 dark:hover:border-zinc-400 hover:gap-3 transition-all duration-200"
                >
                  Try an example
                </button>
                <button
                  onClick={handleSavePrompt}
                  disabled={!getPrimaryPromptInput()}
                  title="Save this prompt to your Prompt History"
                  aria-describedby={!getPrimaryPromptInput() ? 'save-prompt-reason' : undefined}
                  className="inline-flex items-center gap-2 px-3 py-1.5 dark:bg-surface-input bg-gray-100 dark:text-text-secondary text-gray-600 font-semibold border dark:border-border border-gray-200 hover:border-zinc-400 dark:hover:border-zinc-400 hover:text-black dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-200"
                >
                  <History size={14} />
                  Save Prompt
                </button>
                {!getPrimaryPromptInput() && (
                  <span
                    id="save-prompt-reason"
                    className="text-[11px] dark:text-text-muted text-gray-500"
                  >
                    Enter a prompt to save it.
                  </span>
                )}
              </div>

              <p className="mb-4 text-[11px] leading-relaxed dark:text-text-muted text-gray-500">
                {PROMPT_HISTORY_PRIVACY_NOTE}
              </p>

              {pasteNotice && (
                <p
                  role="status"
                  className="mb-4 border border-zinc-300 bg-zinc-50 px-4 py-3 text-xs leading-relaxed text-zinc-700 dark:border-border dark:bg-surface-card dark:text-text-secondary"
                >
                  {pasteNotice}
                </p>
              )}

              {promptSaveStatus && (
                <p
                  role="status"
                  className="mb-4 border border-zinc-300 bg-zinc-50 px-4 py-3 text-xs leading-relaxed text-zinc-700 dark:border-border dark:bg-surface-card dark:text-text-secondary"
                >
                  {promptSaveStatus}
                </p>
              )}

              {sensitiveSave && (
                <div
                  role="alert"
                  aria-labelledby="prompt-sensitive-title"
                  className="mb-4 border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:text-amber-100"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <h3 id="prompt-sensitive-title" className="text-xs font-bold">
                        This prompt may contain sensitive data
                      </h3>
                      <p>
                        Detected: {sensitiveSave.findings.join(', ')}. Saving would keep it in
                        Prompt History in this browser. Redact recognized values first or leave this
                        prompt out of history.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveRedactedPrompt}
                          className="h-8 px-3 text-xs font-semibold bg-zinc-700 text-white hover:bg-zinc-600 transition-colors"
                        >
                          Redact and save
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveSensitiveAnyway}
                          className="h-8 px-3 text-xs font-semibold border border-amber-600/40 hover:bg-amber-500/10 transition-colors"
                        >
                          Save without redacting
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelSensitiveSave}
                          className="h-8 px-3 text-xs font-semibold border border-gray-300 dark:border-border hover:bg-gray-100 dark:hover:bg-surface-hover transition-colors"
                        >
                          Don&apos;t save to history
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Prompt Playground */}
              <div className="mb-4 border transition-colors duration-200 dark:bg-surface-card dark:border-border bg-white border-gray-200">
                <button
                  onClick={() => setPlaygroundOpen(!playgroundOpen)}
                  className="w-full flex items-center justify-between px-4 py-3 text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Sparkles size={14} className="text-zinc-500 dark:text-zinc-400" />
                    <span className="text-xs font-semibold dark:text-text-primary text-gray-700">
                      Prompt Playground
                    </span>
                    {isPromptModified && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 bg-zinc-400/10 text-zinc-500 border border-zinc-400/20">
                        Modified
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] dark:text-text-muted text-gray-400">
                      {playgroundOpen ? 'Collapse' : 'Edit system prompt'}
                    </span>
                    {playgroundOpen ? (
                      <ChevronDown
                        size={14}
                        className="dark:text-text-muted text-gray-400 transition-transform"
                      />
                    ) : (
                      <ChevronRight
                        size={14}
                        className="dark:text-text-muted text-gray-400 transition-transform"
                      />
                    )}
                  </div>
                </button>

                {playgroundOpen && (
                  <div className="px-4 pb-4 animate-fade-in">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-medium dark:text-text-secondary text-gray-500">
                        System Prompt
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        <TokenCounter
                          value={customPrompt}
                          modelId={selectedModel}
                          scope="the system instruction"
                        />
                        <CharCounter value={customPrompt} maxLength={MAX_CHAR_LIMIT} showLimit />

                        {/* Copy button - always visible */}
                        <button
                          type="button"
                          onClick={handleCopyPrompt}
                          disabled={!customPrompt.trim()}
                          aria-label="Copy system prompt"
                          title={customPrompt.trim() ? 'Copy system prompt' : 'No prompt to copy'}
                          className="flex items-center gap-1 text-[10px] font-medium text-zinc-500 dark:text-text-muted hover:text-zinc-900 dark:hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          {copied ? (
                            <>
                              <Check size={10} aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy size={10} aria-hidden="true" />
                              Copy
                            </>
                          )}
                        </button>

                        {/* Reset button - only visible when modified */}
                        {isPromptModified && (
                          <button
                            type="button"
                            onClick={() => setCustomPrompt(agent.systemPrompt)}
                            className="flex items-center gap-1 text-[10px] font-medium text-zinc-900 dark:text-white hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                            title="Reset to default prompt"
                          >
                            <RotateCw size={10} />
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="relative">
                      <textarea
                        aria-label="Custom system prompt"
                        value={customPrompt}
                        onChange={(e) => {
                          if (e.target.value.length <= MAX_CHAR_LIMIT) {
                            setCustomPrompt(e.target.value)
                          }
                        }}
                        onPaste={handlePromptPaste}
                        rows={10}
                        maxLength={MAX_CHAR_LIMIT}
                        spellCheck={false}
                        className="w-full pl-3 pr-10 py-2.5 text-xs font-mono leading-relaxed transition-colors resize-y dark:bg-[#0A0A0A] dark:border-border dark:text-text-secondary text-gray-600 dark:placeholder:text-text-muted bg-gray-50 border border-gray-200 text-gray-700 placeholder:text-gray-400 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
                        placeholder="Enter your custom system prompt..."
                      />
                      <VoiceInput
                        value={customPrompt}
                        onChange={(v) => {
                          if (v.length <= MAX_CHAR_LIMIT) setCustomPrompt(v)
                        }}
                        className="top-2 right-2"
                      />
                    </div>

                    {isPromptModified && (
                      <p className="mt-2 text-[10px] dark:text-zinc-400/80 text-zinc-600 flex items-center gap-1">
                        <Sparkles size={10} />
                        You're using a custom prompt. This won't affect other users.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Model Analyser Panel */}
              <div className="mb-4 border transition-colors duration-200 dark:bg-surface-card dark:border-border bg-white border-gray-200">
                <button
                  onClick={() => setAnalyserOpen(!analyserOpen)}
                  className="w-full flex items-center justify-between px-4 py-3 text-left group"
                >
                  <div className="flex items-center gap-2">
                    <Zap size={14} className="text-zinc-900 dark:text-white" />
                    <span className="text-xs font-semibold dark:text-text-primary text-gray-700">
                      Model Analyser
                    </span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 bg-zinc-500/10 text-zinc-900 dark:text-white border border-zinc-500/20">
                      Beta
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] dark:text-text-muted text-gray-400">
                      {analyserOpen ? 'Collapse' : 'Find the best model for this agent'}
                    </span>
                    {analyserOpen ? (
                      <ChevronDown size={14} className="dark:text-text-muted text-gray-400" />
                    ) : (
                      <ChevronRight size={14} className="dark:text-text-muted text-gray-400" />
                    )}
                  </div>
                </button>

                {analyserOpen && (
                  <div className="px-4 pb-4 animate-fade-in">
                    {!apiKey && (
                      <p className="text-xs dark:text-text-muted text-gray-400 mb-3">
                        {MISSING_API_KEY_MESSAGE}
                      </p>
                    )}
                    {apiKey && !modelRecommendation && !analyserLoading && (
                      <button
                        onClick={handleAnalyseModels}
                        className="flex items-center gap-2 h-8 px-3 font-semibold text-white bg-zinc-600 hover:bg-zinc-500 transition-colors duration-200"
                      >
                        <Zap size={12} />
                        Analyse Models
                      </button>
                    )}
                    {analyserLoading && (
                      <div className="flex items-center gap-2 text-xs text-zinc-900 dark:text-white">
                        <Loader2 size={14} className="animate-spin" />
                        Analysing best models for this agent...
                      </div>
                    )}
                    {modelRecommendation && (
                      <div className="mt-2">
                        <OutputRenderer
                          content={modelRecommendation}
                          outputType="markdown"
                          agentName="Model Analyser"
                          systemPrompt=""
                        />
                        <button
                          onClick={() => setModelRecommendation(null)}
                          className="mt-2 text-[10px] text-zinc-900 dark:text-white hover:underline"
                        >
                          ↺ Re-analyse
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 mb-6">
                {loading ? (
                  <button
                    onClick={handleStop}
                    className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-zinc-500 hover:bg-zinc-600 transition-all duration-200 active:scale-[0.98]"
                  >
                    <StopCircle size={16} />
                    Stop
                  </button>
                ) : (
                  <button
                    onClick={handleRun}
                    disabled={!canRun() || isOffline}
                    aria-describedby={modelValidationError ? 'model-selection-error' : undefined}
                    title={
                      modelValidationError
                        ? modelValidationError
                        : isOffline
                          ? 'Reconnect to the internet to run live AI agents.'
                          : undefined
                    }
                    className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-200 active:scale-[0.98]"
                  >
                    <Zap size={16} />
                    Run Agent
                  </button>
                )}

                <button
                  onClick={handleClear}
                  disabled={!hasInputContent()}
                  aria-describedby={!hasInputContent() ? 'clear-reason' : undefined}
                  className="flex items-center gap-1.5 h-8 px-3 text-sm font-medium transition-colors dark:text-text-secondary dark:hover:text-text-primary dark:hover:bg-surface-hover text-gray-500 hover:text-gray-900 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent dark:disabled:hover:bg-transparent"
                >
                  <RotateCcw size={14} />
                  Clear
                </button>
                {!hasInputContent() && (
                  <span id="clear-reason" className="sr-only">
                    Nothing to clear yet.
                  </span>
                )}
                {isOffline && (
                  <span
                    role="status"
                    className="text-xs font-medium text-amber-700 dark:text-amber-300"
                  >
                    Offline — live AI runs require an internet connection.
                  </span>
                )}

                {/* Schedule button */}
                <button
                  onClick={() => setScheduleModalOpen(true)}
                  disabled={!hasRequiredInputs()}
                  aria-describedby={!hasRequiredInputs() ? 'schedule-reason' : undefined}
                  title={
                    hasRequiredInputs()
                      ? 'Schedule this agent to run automatically'
                      : 'Fill required inputs before scheduling'
                  }
                  className="flex items-center gap-1.5 h-8 px-3 text-sm font-medium transition-colors dark:text-text-secondary dark:hover:text-text-primary dark:hover:bg-surface-hover text-gray-500 hover:text-gray-900 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent dark:disabled:hover:bg-transparent"
                >
                  <CalendarClock size={14} />
                  Schedule
                </button>
                {!hasRequiredInputs() && (
                  <span
                    id="schedule-reason"
                    className="text-[11px] dark:text-text-muted text-gray-500"
                  >
                    Fill required inputs before scheduling.
                  </span>
                )}

                {duration && (
                  <div className="flex items-center gap-1 text-[11px] dark:text-text-muted text-gray-400 ml-auto">
                    <Clock size={11} />
                    {(duration / 1000).toFixed(1)}s
                  </div>
                )}
              </div>

              <div className="mb-4">
                <CostEstimator
                  inputText={buildUserMessage()}
                  systemPrompt={customPrompt}
                  modelId={selectedModel}
                />
              </div>

              {error && error.type === 'invalid_api_key' ? (
                <ErrorCard
                  message={
                    <>
                      <strong>
                        {error.provider === 'openai' &&
                          'Your OpenAI API key is invalid or expired.'}
                        {error.provider === 'anthropic' &&
                          'Your Anthropic API key is invalid or expired.'}
                        {error.provider === 'gemini' &&
                          'Your Google Gemini API key is invalid or expired.'}
                        {!['openai', 'anthropic', 'gemini'].includes(error.provider) &&
                          'Your API key is invalid or expired.'}
                      </strong>
                      <div className="mt-1">
                        Update the key above, then retry. Your inputs stay in place.
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={focusApiKeyInput}
                          className="inline-flex h-8 items-center border border-zinc-900 bg-zinc-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-zinc-700 dark:border-white dark:bg-white dark:text-black dark:hover:bg-zinc-200"
                        >
                          Update API key
                        </button>
                        <button
                          type="button"
                          onClick={handleRun}
                          disabled={!canRun() || loading}
                          className="inline-flex h-8 items-center border border-gray-300 px-3 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-border dark:text-text-secondary dark:hover:bg-surface-hover"
                        >
                          Retry run
                        </button>
                      </div>
                      {error.detail && (
                        <>
                          <br />
                          <br />
                          <span className="text-xs text-gray-400">Details: {error.detail}</span>
                        </>
                      )}
                    </>
                  }
                />
              ) : (
                error && <ErrorCard message={error.message || error} />
              )}

              {historyNotice && (
                <div
                  role="status"
                  className="mb-4 flex items-start gap-3 border border-zinc-300 bg-zinc-50 px-4 py-3 text-xs leading-relaxed text-zinc-700 dark:border-border dark:bg-surface-card dark:text-text-secondary"
                >
                  <AlertTriangle
                    size={14}
                    className="mt-0.5 flex-shrink-0 text-zinc-500"
                    aria-hidden="true"
                  />
                  <p className="flex-1">{historyNotice}</p>
                  <button
                    type="button"
                    onClick={() => setHistoryNotice(null)}
                    className="btn-ghost h-6 px-2 text-[11px]"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {loading && !isStreaming && (
                <div className=" border p-6 dark:bg-surface-card dark:border-border bg-white border-gray-200 text-center animate-fade-in">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <Loader2 size={16} className="animate-spin text-zinc-900 dark:text-white" />
                    <span className="text-xs font-medium text-zinc-900 dark:text-white">
                      Connecting to API...
                    </span>
                  </div>
                  <p className="text-sm dark:text-text-secondary text-gray-500 transition-colors duration-500">
                    {LOADING_MESSAGES[msgIndex]}
                  </p>
                </div>
              )}

              {isStreaming && streamingOutput && (
                <div className="animate-fade-in">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="eyebrow">Output</span>
                    <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-900 dark:text-white">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full bg-zinc-400 dark:bg-white opacity-75"></span>
                        <span className="relative inline-flex h-2 w-2 bg-zinc-600 dark:bg-white"></span>
                      </span>
                      Streaming....
                    </span>
                  </div>
                  <div className=" border p-4 dark:bg-surface-card dark:border-border bg-white border-gray-200">
                    <div className="markdown-output text-sm dark:text-text-primary text-gray-900">
                      <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-sans leading-relaxed">
                        {streamingOutput}
                        <span className="inline-block w-[2px] h-[1em] bg-zinc-900 dark:bg-white animate-blink ml-0.5 align-middle" />
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {output && !isStreaming && (
                <div className="space-y-4">
                  <ErrorBoundary variant="output">
                    <OutputRenderer
                      content={output}
                      outputType={agent.outputType}
                      agentName={agent.name}
                      systemPrompt={lastRunSystemPrompt}
                      userMessage={lastRunUserMessage}
                    />
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <button
                        onClick={() => setShowModelSwitcher(!showModelSwitcher)}
                        className="flex items-center gap-2 h-8 px-3 text-sm bg-zinc-500/10 hover:bg-zinc-500/20 text-zinc-900 dark:text-white"
                      >
                        <RotateCw size={14} />
                        Try Different Model
                      </button>

                      <span className="text-xs text-gray-500 [overflow-wrap:anywhere]">
                        Current: {selectedModel}
                      </span>
                    </div>
                    {showModelSwitcher && (
                      <div className="mt-3 p-4 border flex flex-wrap gap-3 items-center">
                        <CustomSelect
                          label="Provider"
                          value={provider}
                          onChange={setProvider}
                          options={[
                            { value: 'openai', label: 'OpenAI' },
                            { value: 'anthropic', label: 'Anthropic' },
                            { value: 'gemini', label: 'Gemini' },
                            { value: 'openrouter', label: 'OpenRouter' },
                          ]}
                        />

                        <CustomSelect
                          label="Model"
                          value={selectedModel}
                          onChange={setSelectedModel}
                          options={getProviderModels(resolvedProvider)}
                        />

                        <button
                          onClick={async () => {
                            setShowModelSwitcher(false)
                            await handleRun()
                          }}
                          disabled={Boolean(modelValidationError) || loading}
                          className="h-8 px-3 bg-black dark:bg-white text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Run Again
                        </button>
                      </div>
                    )}
                  </ErrorBoundary>
                  <div className="mt-4">
                    <RunRating agentId={agent.id} runId={lastRunId} />
                    <button
                      onClick={handleSendToWorkflow}
                      className="flex items-center gap-2 h-8 px-3 text-sm font-semibold text-zinc-900 dark:text-white bg-zinc-500/10 hover:bg-zinc-500/20 transition-colors border border-zinc-500/20"
                    >
                      <GitBranch size={16} />
                      Send output to Workflow Builder →
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <AgentActivity key={agent.id} agentId={agent.id} />

          {/* Prompt History Panel */}
          <PromptHistoryPanel
            open={historyPanelOpen}
            onClose={() => setHistoryPanelOpen(false)}
            onUsePrompt={handleUsePrompt}
          />

          {/* Schedule Agent Modal */}
          {scheduleModalOpen && (
            <ScheduleAgentModal
              agent={agent}
              inputs={inputs}
              provider={provider}
              apiKey={apiKey}
              onSchedule={(scheduleData) => {
                addJob({
                  agentId: agent.id,
                  agentName: agent.name,
                  agentDefinition: agent,
                  inputs: { ...inputs },
                  ...scheduleData,
                })
              }}
              onClose={() => setScheduleModalOpen(false)}
            />
          )}
        </>
      )}
    </div>
  )
}
