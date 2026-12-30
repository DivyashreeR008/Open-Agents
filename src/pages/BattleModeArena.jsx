import { useState, useEffect, useCallback, useRef } from 'react'
import { BATTLE_MISSING_API_KEY_MESSAGE } from '../lib/apiKeyMessages'
import { useTimedState } from '../lib/useTimedState'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  Cpu,
  Loader2,
  Trophy,
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Zap,
  RefreshCw,
  Clock,
} from 'lucide-react'
import { runAgent } from '../lib/llmAdapter'
import { recordAnalyticsRun } from '../lib/useAnalytics'
import OutputMarkdown from '../components/OutputMarkdown'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import {
  EXECUTION_MODES,
  getBattleExecutionMode,
  normalizeBattleExecutionMode,
  setBattleExecutionMode,
} from '../lib/battleExecutionMode'
import { loadBattle, saveBattle } from '../lib/battleResults'
import BattleUnavailable from '../components/BattleUnavailable'

// Timeout configuration for LLM requests (in milliseconds)
// Prevents runaway API calls from indefinitely blocking the UI
const LLM_REQUEST_TIMEOUT_MS = 60000 // 60 seconds - reasonable for most LLM calls
const TIMEOUT_ERROR_MESSAGE =
  'Request timed out - the LLM took too long to respond. Please try again.'

export const PROVIDERS = [
  {
    id: 'openai',
    label: 'GPT-4o',
    model: 'gpt-4o',
    color: 'white',
    borderClass: 'border-zinc-400/40 battle-card-white',
    headerBg: 'bg-zinc-400/10 border-b border-zinc-400/30',
    textColor: 'text-zinc-400',
    btnBg:
      'bg-zinc-400/10 hover:bg-zinc-400/20 text-zinc-400 border-zinc-400/40 border-2 hover:border-zinc-300/60 battle-btn-secondary',
    loaderColor: 'text-zinc-400',
    glowHex: '#FFFFFF',
  },
  {
    id: 'anthropic',
    label: 'Claude Sonnet',
    model: 'claude-3-5-sonnet-20241022',
    color: 'white',
    borderClass: 'border-zinc-400/40 battle-card-white',
    headerBg: 'bg-zinc-400/10 border-b border-zinc-400/30',
    textColor: 'text-zinc-400',
    btnBg:
      'bg-zinc-400/10 hover:bg-zinc-400/20 text-zinc-400 border-zinc-400/40 border-2 hover:border-zinc-300/60 battle-btn-secondary',
    loaderColor: 'text-zinc-400',
    glowHex: '#FFFFFF',
  },
  {
    id: 'gemini',
    label: 'Gemini Flash',
    model: 'gemini-2.5-flash',
    color: 'white',
    borderClass: 'border-zinc-400/40 battle-card-white',
    headerBg: 'bg-zinc-400/10 border-b border-zinc-400/30',
    textColor: 'text-zinc-400',
    btnBg:
      'bg-zinc-400/10 hover:bg-zinc-400/20 text-zinc-400 border-zinc-400/40 border-2 hover:border-zinc-300/60 battle-btn-secondary',
    loaderColor: 'text-zinc-400',
    glowHex: '#FFFFFF',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    model: 'openai/gpt-4o-mini',
    color: 'white',
    borderClass: 'border-zinc-400/40 battle-card-white',
    headerBg: 'bg-zinc-400/10 border-b border-zinc-400/30',
    textColor: 'text-zinc-400',
    btnBg:
      'bg-zinc-400/10 hover:bg-zinc-400/20 text-zinc-400 border-zinc-400/40 border-2 hover:border-zinc-300/60 battle-btn-secondary',
    loaderColor: 'text-zinc-400',
    glowHex: '#FFFFFF',
  },
]

function buildUserMessage(agent, inputs) {
  const parts = []
  agent.inputs.forEach((input) => {
    const val = inputs[input.id]
    if (!val || (Array.isArray(val) && val.length === 0)) return
    parts.push(Array.isArray(val) ? `${input.label}: ${val.join(', ')}` : `${input.label}: ${val}`)
  })
  return parts.join('\n\n')
}

function handlePaneKeyDown(e) {
  if (e.target !== e.currentTarget) return
  const panes = Array.from(e.currentTarget.parentElement.querySelectorAll('[data-arena-pane]'))
  const i = panes.indexOf(e.currentTarget)
  let next = null
  if (e.key === 'ArrowRight') next = panes[Math.min(i + 1, panes.length - 1)]
  else if (e.key === 'ArrowLeft') next = panes[Math.max(i - 1, 0)]
  else if (e.key === 'Home') next = panes[0]
  else if (e.key === 'End') next = panes[panes.length - 1]
  if (next) {
    e.preventDefault()
    next.focus()
  }
}

const STATUS_LABELS = {
  queued: 'Queued',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
}

const STATUS_STYLES = {
  queued:
    'dark:text-zinc-400 text-gray-700 dark:bg-zinc-400/5 bg-gray-100 dark:border-zinc-500/30 border-gray-300',
  running:
    'dark:text-zinc-300 text-zinc-800 dark:bg-zinc-400/10 bg-zinc-100 dark:border-zinc-400/40 border-zinc-300',
  done: 'dark:text-emerald-400 text-emerald-700 dark:bg-emerald-400/10 bg-emerald-50 dark:border-emerald-400/30 border-emerald-300',
  failed:
    'dark:text-red-400 text-red-700 dark:bg-red-400/10 bg-red-50 dark:border-red-400/30 border-red-300',
}

function buildInitialResults(apiKeys, mode) {
  let firstConfiguredSeen = false
  return Object.fromEntries(
    PROVIDERS.map((prov) => {
      const configuredKey = (apiKeys?.[prov.id] || '').trim()
      if (!configuredKey) {
        return [
          prov.id,
          {
            status: 'failed',
            loading: false,
            content: null,
            error: BATTLE_MISSING_API_KEY_MESSAGE,
            duration: null,
          },
        ]
      }
      const shouldStartImmediately = mode !== EXECUTION_MODES.SEQUENTIAL || !firstConfiguredSeen
      firstConfiguredSeen = true
      return [
        prov.id,
        {
          status: shouldStartImmediately ? 'running' : 'queued',
          loading: shouldStartImmediately,
          content: null,
          error: null,
          duration: null,
        },
      ]
    })
  )
}

// Entries written by an older build may lack a provider that is listed now.
function restoreResults(saved) {
  return Object.fromEntries(
    PROVIDERS.map(({ id }) => [
      id,
      ['done', 'failed'].includes(saved[id]?.status)
        ? saved[id]
        : {
            status: 'failed',
            loading: false,
            content: null,
            error: 'No saved result for this provider.',
            duration: null,
          },
    ])
  )
}

// Opening another battle's URL remounts the arena. A run adding its own id to the URL does not.
export default function BattleModeArena() {
  const urlId = new URLSearchParams(useLocation().search).get('battle')
  const openView = () => ({
    urlId,
    battleId: urlId || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
  })
  const [view, setView] = useState(openView)
  if (urlId !== view.urlId && urlId !== view.battleId) setView(openView())

  return <Arena key={view.battleId} battleId={view.battleId} isSavedView={view.urlId !== null} />
}

function Arena({ battleId, isSavedView }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { agent, inputs, apiKeys, executionMode: routeExecutionMode } = location.state || {}
  const canRun = Boolean(agent && inputs && apiKeys)

  const [restored] = useState(() => (isSavedView ? loadBattle(battleId) : null))
  const shownAgent = restored?.agent ?? agent
  useDocumentTitle(shownAgent?.name ? `${shownAgent.name} Battle` : 'Battle Arena')

  // True from the moment this page sends a request until its outcome is saved.
  const unsavedRunRef = useRef(false)
  const [savedId, setSavedId] = useState(restored?.id ?? null)
  const [saveFailed, setSaveFailed] = useState(false)

  const [executionMode, setExecutionMode] = useState(() =>
    routeExecutionMode ? normalizeBattleExecutionMode(routeExecutionMode) : getBattleExecutionMode()
  )

  const [results, setResults] = useState(() =>
    restored ? restoreResults(restored.results) : buildInitialResults(apiKeys, executionMode)
  )

  const [promptViewerOpen, setPromptViewerOpen] = useState(false)
  const [prompts, setPrompts] = useState(() =>
    Object.fromEntries(
      PROVIDERS.map(({ id }) => [
        id,
        restored && canRun && (apiKeys[id] || '').trim()
          ? { systemPrompt: agent.systemPrompt, userMessage: buildUserMessage(agent, inputs) }
          : null,
      ])
    )
  )

  const [copiedProvider, setCopiedProvider] = useTimedState(null)
  const [copyAnnouncement, setCopyAnnouncement] = useTimedState('')

  // Store AbortControllers for each provider so we can cancel requests if needed
  const abortControllersRef = useRef({
    openai: new AbortController(),
    anthropic: new AbortController(),
    gemini: new AbortController(),
    openrouter: new AbortController(),
  })

  // Generation token and per-run started set keep sequential loops, re-runs, and unmounts race-free
  const runGenerationRef = useRef(0)
  // A restored battle has nothing left to start, so a mode change must not send requests
  const startedInRunRef = useRef(new Set(restored ? PROVIDERS.map((p) => p.id) : []))

  // Tracks which provider finished (success or error) first
  const [firstFinisher, setFirstFinisher] = useState(restored?.firstFinisher ?? null)
  // Flips to true once all four are done, triggers the reveal animation
  const [revealTriggered, setRevealTriggered] = useState(false)
  const [modeAnnouncement, setModeAnnouncement] = useState('')

  const allDone = PROVIDERS.every(
    (p) => results[p.id].status === 'done' || results[p.id].status === 'failed'
  )

  useEffect(() => {
    if (allDone) setRevealTriggered(true)
  }, [allDone])

  // Redirect if no state
  useEffect(() => {
    if (!isSavedView && !canRun) {
      navigate('/battle/setup', { replace: true })
    }
  }, [isSavedView, canRun, navigate])

  useEffect(() => {
    if (!allDone || !unsavedRunRef.current) return
    if (!PROVIDERS.some((p) => results[p.id].status === 'done')) return
    unsavedRunRef.current = false
    const ok = saveBattle({ id: battleId, agent, results, firstFinisher })
    setSaveFailed(!ok)
    setSavedId(ok ? battleId : null)
    if (ok) {
      navigate(`/battle/arena?battle=${encodeURIComponent(battleId)}`, {
        replace: true,
        state: location.state,
      })
    }
  }, [allDone, results]) // eslint-disable-line react-hooks/exhaustive-deps

  // Runs (or re-runs) a single provider's request. Shared by the initial
  // battle runner (parallel or sequential) and by the per-panel retry button,
  // so a retry only touches the one panel and leaves the others untouched.
  // Providers without a configured key resolve immediately to a failed state.
  const runProvider = useCallback(
    (prov, runId = runGenerationRef.current) => {
      const configuredKey = (apiKeys?.[prov.id] || '').trim()
      if (!configuredKey) {
        if (runId === runGenerationRef.current) {
          setResults((prev) => ({
            ...prev,
            [prov.id]: {
              status: 'failed',
              loading: false,
              content: null,
              error: BATTLE_MISSING_API_KEY_MESSAGE,
              duration: null,
            },
          }))
        }
        return Promise.resolve()
      }

      const userMessage = buildUserMessage(agent, inputs)
      unsavedRunRef.current = true

      setPrompts((prev) => ({
        ...prev,
        [prov.id]: {
          systemPrompt: agent.systemPrompt,
          userMessage,
        },
      }))

      // Reset AbortController for this request
      abortControllersRef.current[prov.id] = new AbortController()
      const controller = abortControllersRef.current[prov.id]

      // Create a timeout that aborts the request after LLM_REQUEST_TIMEOUT_MS
      const timeoutId = setTimeout(() => {
        controller.abort()
      }, LLM_REQUEST_TIMEOUT_MS)

      return runAgent(
        {
          provider: prov.id,
          model: prov.model,
          apiKey: configuredKey,
          systemPrompt: agent.systemPrompt,
          userMessage,
        },
        {
          signal: controller.signal, // Pass the abort signal to runAgent
        }
      )
        .then((result) => {
          clearTimeout(timeoutId)
          if (runId !== runGenerationRef.current) return
          recordAnalyticsRun({
            agentId: agent.id,
            agentName: agent.name,
            category: agent.category,
            provider: prov.id,
            model: prov.model,
            duration: result.duration,
          })
          setResults((prev) => ({
            ...prev,
            [prov.id]: {
              status: 'done',
              loading: false,
              content: result.content,
              error: null,
              duration: result.duration,
            },
          }))
          setFirstFinisher((prev) => prev ?? prov.id)
        })
        .catch((err) => {
          clearTimeout(timeoutId)
          if (runId !== runGenerationRef.current) return
          // Handle timeout errors specifically
          let errorMessage = err?.message || 'An unknown error occurred'
          if (err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
            errorMessage = TIMEOUT_ERROR_MESSAGE
          }
          setResults((prev) => ({
            ...prev,
            [prov.id]: {
              status: 'failed',
              loading: false,
              content: null,
              error: errorMessage,
              duration: null,
            },
          }))
        })
    },
    [agent, inputs, apiKeys]
  )

  const startBattle = useCallback(
    async (mode, { resetResults = false } = {}) => {
      Object.values(abortControllersRef.current).forEach((controller) => {
        controller.abort()
      })
      const runId = ++runGenerationRef.current
      startedInRunRef.current = new Set()

      if (resetResults) {
        setFirstFinisher(null)
        setRevealTriggered(false)
        setResults(buildInitialResults(apiKeys, mode))
      }

      if (mode === EXECUTION_MODES.SEQUENTIAL) {
        for (const prov of PROVIDERS) {
          if (runId !== runGenerationRef.current) break
          if (startedInRunRef.current.has(prov.id)) continue
          startedInRunRef.current.add(prov.id)

          const configuredKey = (apiKeys?.[prov.id] || '').trim()
          if (!configuredKey) {
            await runProvider(prov, runId)
            continue
          }

          setResults((prev) => ({
            ...prev,
            [prov.id]: {
              status: 'running',
              loading: true,
              content: null,
              error: null,
              duration: null,
            },
          }))

          await runProvider(prov, runId)
        }
        return
      }

      PROVIDERS.forEach((prov) => {
        startedInRunRef.current.add(prov.id)
        runProvider(prov, runId)
      })
    },
    [apiKeys, runProvider]
  )

  // Fire provider API calls according to the selected execution mode on mount
  useEffect(() => {
    if (!isSavedView && canRun) startBattle(executionMode)

    // Cleanup: cancel sequential queue and abort all pending requests on unmount
    return () => {
      runGenerationRef.current += 1
      Object.values(abortControllersRef.current).forEach((controller) => {
        controller.abort()
      })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleExecutionModeChange = (nextMode) => {
    const normalized = normalizeBattleExecutionMode(nextMode)
    setExecutionMode(normalized)
    setBattleExecutionMode(normalized)
    setModeAnnouncement(
      `Execution mode set to ${normalized === EXECUTION_MODES.SEQUENTIAL ? 'Sequential' : 'Parallel'}.`
    )

    if (normalized === EXECUTION_MODES.PARALLEL) {
      const runId = runGenerationRef.current
      PROVIDERS.forEach((prov) => {
        if (startedInRunRef.current.has(prov.id)) return
        startedInRunRef.current.add(prov.id)
        const configuredKey = (apiKeys?.[prov.id] || '').trim()
        if (configuredKey) {
          setResults((prev) => ({
            ...prev,
            [prov.id]: {
              status: 'running',
              loading: true,
              content: null,
              error: null,
              duration: null,
            },
          }))
        }
        runProvider(prov, runId)
      })
    }
  }

  // Retry just one provider's panel: clears only that panel's output/error
  // state and re-fires runAgent for that provider alone.
  const handleRetryProvider = (providerId) => {
    const prov = PROVIDERS.find((p) => p.id === providerId)
    if (!prov) return

    startedInRunRef.current.add(providerId)
    setResults((prev) => ({
      ...prev,
      [providerId]: {
        status: 'running',
        loading: true,
        content: null,
        error: null,
        duration: null,
      },
    }))

    runProvider(prov, runGenerationRef.current)
  }

  const handlePickWinner = (providerId) => {
    const prov = PROVIDERS.find((p) => p.id === providerId)
    const query =
      savedId && !unsavedRunRef.current
        ? `?${new URLSearchParams({ battle: savedId, provider: providerId })}`
        : ''
    navigate(`/battle/winner${query}`, {
      state: {
        provider: prov,
        content: results[providerId].content,
        duration: results[providerId].duration,
        agentName: shownAgent?.name,
      },
    })
  }

  const handleCopyPrompt = async (providerId, providerLabel, promptData) => {
    const copyText = `System Prompt: ${promptData?.systemPrompt || 'Not available'}\n\nUser Prompt: ${promptData?.userMessage || 'Not available'}`

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API is unavailable')
      }

      await navigator.clipboard.writeText(copyText)
      setCopiedProvider(providerId, 2000)
      setCopyAnnouncement(`${providerLabel} prompt copied to clipboard.`)
    } catch {
      setCopiedProvider(null)
      setCopyAnnouncement(`Unable to copy the ${providerLabel} prompt. Please try again.`)
    }
  }

  if (isSavedView && !restored) {
    return <BattleUnavailable onNewBattle={() => navigate('/battle/setup')} />
  }

  if (!shownAgent) return null

  return (
    <div className="min-h-screen transition-colors duration-300 dark:bg-surface bg-gray-50 dark:text-text-primary text-gray-900 battle-page-transition">
      <style>{`
        @keyframes battleCardPulse {
          0%, 100% { transform: scale(1); box-shadow: 0 0 0px 0px var(--glow-color, transparent); }
          50% { transform: scale(1.015); box-shadow: 0 0 22px 2px var(--glow-color, transparent); }
        }
        @keyframes battleProgressSlide {
          0% { left: -40%; }
          100% { left: 110%; }
        }
        @keyframes battleBadgePop {
          0% { transform: scale(0.4); opacity: 0; }
          60% { transform: scale(1.15); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes battleReveal {
          0% { opacity: 0.55; transform: scale(0.96) translateY(6px); filter: brightness(1.5); }
          55% { opacity: 1; transform: scale(1.015) translateY(-2px); filter: brightness(1.25); }
          100% { opacity: 1; transform: scale(1) translateY(0); filter: brightness(1); }
        }
        @keyframes battleButtonRise {
          0% { opacity: 0; transform: translateY(18px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes battleButtonGlow {
          0%, 100% { box-shadow: 0 0 0px 0px var(--glow-color, transparent); }
          50% { box-shadow: 0 0 16px 2px var(--glow-color, transparent); }
        }
        .battle-card-loading {
          animation: battleCardPulse 2.2s ease-in-out infinite;
        }
        .battle-progress-fill {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 40%;
          border-radius: 9999px;
          animation: battleProgressSlide 1.3s ease-in-out infinite;
        }
        .battle-badge-pop {
          animation: battleBadgePop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }
        .battle-card-reveal {
          animation: battleReveal 0.7s ease-out both;
        }
        .battle-button-enter {
          animation: battleButtonRise 0.45s ease-out both,
            battleButtonGlow 2.4s ease-in-out 0.45s infinite;
        }
      `}</style>

      <main className="pt-14 px-4 py-8">
        {/* Back */}
        <button
          onClick={() => navigate('/battle/setup')}
          className="flex items-center gap-1.5 text-xs font-medium dark:text-text-secondary text-gray-700 hover:dark:text-text-primary hover:text-gray-900 transition-all duration-200 hover:gap-2 mb-8"
        >
          <ArrowLeft size={14} />
          Back to Setup
        </button>

        {/* Header */}
        <div className="text-center mb-10 battle-fade-in">
          <h1 className="text-3xl font-extrabold tracking-wider mb-2 dark:text-text-primary text-gray-900">
            Battle Arena
          </h1>
          <p className="text-base dark:text-text-primary text-gray-900 [overflow-wrap:anywhere]">
            {restored ? 'Saved results for' : 'Running'}{' '}
            <span className="dark:text-text-primary text-gray-900 font-semibold">
              {shownAgent.name}
            </span>
            {!restored && ' across your configured providers'}
          </p>
          {saveFailed && (
            <p
              role="status"
              aria-label="Battle not saved"
              className="mt-3 text-xs font-medium dark:text-red-400 text-red-700"
            >
              This battle could not be saved and will be lost on reload.
            </p>
          )}
          {canRun && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <div
                role="group"
                aria-label="Execution mode"
                className="inline-flex border dark:border-border border-gray-300 dark:bg-surface-card bg-white"
              >
                <button
                  type="button"
                  aria-pressed={executionMode === EXECUTION_MODES.PARALLEL}
                  onClick={() => handleExecutionModeChange(EXECUTION_MODES.PARALLEL)}
                  className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                    executionMode === EXECUTION_MODES.PARALLEL
                      ? 'dark:bg-zinc-400/20 bg-gray-900 dark:text-white text-white'
                      : 'dark:text-text-muted text-gray-700 hover:dark:text-white hover:text-gray-900'
                  }`}
                >
                  Parallel
                </button>
                <button
                  type="button"
                  aria-pressed={executionMode === EXECUTION_MODES.SEQUENTIAL}
                  onClick={() => handleExecutionModeChange(EXECUTION_MODES.SEQUENTIAL)}
                  className={`px-3 py-1.5 text-xs font-semibold border-l dark:border-border border-gray-300 transition-colors ${
                    executionMode === EXECUTION_MODES.SEQUENTIAL
                      ? 'dark:bg-zinc-400/20 bg-gray-900 dark:text-white text-white'
                      : 'dark:text-text-muted text-gray-700 hover:dark:text-white hover:text-gray-900'
                  }`}
                >
                  Sequential
                </button>
              </div>
              <p aria-live="polite" aria-atomic="true" className="sr-only">
                {modeAnnouncement}
              </p>
              <button
                type="button"
                onClick={() => startBattle(executionMode, { resetResults: true })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border dark:border-border border-gray-300 dark:bg-surface-card bg-white dark:text-text-secondary text-gray-800 hover:border-gray-400 transition-colors"
              >
                <RefreshCw size={12} aria-hidden="true" />
                Re-run Battle
              </button>
            </div>
          )}
        </div>

        {/* Prompt Comparison Viewer */}
        {canRun && (
          <div className="max-w-7xl mx-auto mb-6">
            <div className="sr-only" role="status" aria-live="polite">
              {copyAnnouncement}
            </div>
            <button
              onClick={() => setPromptViewerOpen(!promptViewerOpen)}
              className="w-full flex items-center justify-between px-5 py-3 dark:bg-surface-card bg-white dark:border-border border-gray-200 hover:border-gray-300 dark:hover:border-gray-600 transition-all duration-200"
            >
              <span className="text-base font-semibold dark:text-text-primary text-gray-900">
                Prompt Comparison Viewer
              </span>
              {promptViewerOpen ? (
                <ChevronDown size={18} className="dark:text-text-muted text-gray-700" />
              ) : (
                <ChevronRight size={18} className="dark:text-text-muted text-gray-700" />
              )}
            </button>

            {promptViewerOpen && (
              <div className="mt-4 battle-fade-in">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
                  {/* OpenAI Column */}
                  <div className="min-w-0 border dark:border-border border-gray-200 dark:bg-surface-card bg-white flex flex-col overflow-hidden">
                    <div className="dark:bg-surface-card bg-white border-b dark:border-border border-gray-200 px-4 py-3 flex items-center justify-between">
                      <span className="text-base font-bold text-zinc-400">OpenAI</span>
                      <button
                        onClick={() => handleCopyPrompt('openai', 'OpenAI', prompts.openai)}
                        className="flex items-center gap-1.5 px-2 py-1 dark:hover:bg-surface hover:bg-gray-100 transition-all duration-200"
                        aria-label="Copy OpenAI prompt"
                      >
                        {copiedProvider === 'openai' ? (
                          <>
                            <Check size={14} className="text-zinc-400" />
                            <span className="text-xs text-zinc-400">Copied</span>
                          </>
                        ) : (
                          <Copy
                            size={14}
                            className="dark:text-text-muted text-gray-700 hover:text-gray-800"
                          />
                        )}
                      </button>
                    </div>
                    <div className="p-4 space-y-4">
                      <div>
                        <span className="text-xs font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          System Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-xs dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.openai?.systemPrompt || 'Prompt not available yet.'}
                        </pre>
                      </div>
                      <div>
                        <span className="text-xs font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          User Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-xs dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.openai?.userMessage || 'Prompt not available yet.'}
                        </pre>
                      </div>
                    </div>
                  </div>

                  {/* Claude Column */}
                  <div className="min-w-0 border dark:border-border border-gray-200 dark:bg-surface-card bg-white flex flex-col overflow-hidden">
                    <div className="dark:bg-surface-card bg-white border-b dark:border-border border-gray-200 px-4 py-3 flex items-center justify-between">
                      <span className="text-base font-bold text-zinc-400">Claude</span>
                      <button
                        onClick={() => handleCopyPrompt('anthropic', 'Claude', prompts.anthropic)}
                        className="flex items-center gap-1.5 px-2 py-1 dark:hover:bg-surface hover:bg-gray-100 transition-all duration-200"
                        aria-label="Copy Claude prompt"
                      >
                        {copiedProvider === 'anthropic' ? (
                          <>
                            <Check size={14} className="text-zinc-400" />
                            <span className="text-xs text-zinc-400">Copied</span>
                          </>
                        ) : (
                          <Copy
                            size={14}
                            className="dark:text-text-muted text-gray-700 hover:text-gray-800"
                          />
                        )}
                      </button>
                    </div>
                    <div className="p-4 space-y-4">
                      <div>
                        <span className="text-xs font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          System Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-xs dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.anthropic?.systemPrompt || 'Prompt not available yet.'}
                        </pre>
                      </div>
                      <div>
                        <span className="text-xs font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          User Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-xs dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.anthropic?.userMessage || 'Prompt not available yet.'}
                        </pre>
                      </div>
                    </div>
                  </div>

                  {/* Gemini Column */}
                  <div className="min-w-0 border dark:border-border border-gray-200 dark:bg-surface-card bg-white flex flex-col overflow-hidden">
                    <div className="dark:bg-surface-card bg-white border-b dark:border-border border-gray-200 px-4 py-3 flex items-center justify-between">
                      <span className="text-base font-bold text-zinc-400">Gemini</span>
                      <button
                        onClick={() => handleCopyPrompt('gemini', 'Gemini', prompts.gemini)}
                        className="flex items-center gap-1.5 px-2 py-1 dark:hover:bg-surface hover:bg-gray-100 transition-all duration-200"
                        aria-label="Copy Gemini prompt"
                      >
                        {copiedProvider === 'gemini' ? (
                          <>
                            <Check size={14} className="text-zinc-400" />
                            <span className="text-xs text-zinc-400">Copied</span>
                          </>
                        ) : (
                          <Copy
                            size={14}
                            className="dark:text-text-primary text-gray-800 hover:text-gray-800"
                          />
                        )}
                      </button>
                    </div>
                    <div className="p-4 space-y-4">
                      <div>
                        <span className="text-base font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          System Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-base dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.gemini?.systemPrompt || 'Prompt not available yet.'}
                        </pre>
                      </div>
                      <div>
                        <span className="text-base font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          User Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-base dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.gemini?.userMessage || 'Prompt not available yet.'}
                        </pre>
                      </div>
                    </div>
                  </div>

                  {/* OpenRouter Column */}
                  <div className="min-w-0 border dark:border-border border-gray-200 dark:bg-surface-card bg-white flex flex-col overflow-hidden">
                    <div className="dark:bg-surface-card bg-white border-b dark:border-border border-gray-200 px-4 py-3 flex items-center justify-between">
                      <span className="text-base font-bold text-zinc-400">OpenRouter</span>
                      <button
                        onClick={() =>
                          handleCopyPrompt('openrouter', 'OpenRouter', prompts.openrouter)
                        }
                        className="flex items-center gap-1.5 px-2 py-1 dark:hover:bg-surface hover:bg-gray-100 transition-all duration-200"
                        aria-label="Copy OpenRouter prompt"
                      >
                        {copiedProvider === 'openrouter' ? (
                          <>
                            <Check size={14} className="text-zinc-400" />
                            <span className="text-xs text-zinc-400">Copied</span>
                          </>
                        ) : (
                          <Copy
                            size={14}
                            className="dark:text-text-muted text-gray-700 hover:text-gray-800"
                          />
                        )}
                      </button>
                    </div>
                    <div className="p-4 space-y-4">
                      <div>
                        <span className="text-xs font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          System Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-xs dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.openrouter?.systemPrompt || 'Prompt not available yet.'}
                        </pre>
                      </div>
                      <div>
                        <span className="text-xs font-semibold dark:text-text-muted text-gray-700 uppercase tracking-wide">
                          User Prompt
                        </span>
                        <pre className="whitespace-pre-wrap break-words overflow-x-auto mt-2 text-xs dark:text-text-secondary text-gray-800 dark:bg-surface-input bg-gray-50 p-3 border dark:border-border border-gray-200">
                          {prompts.openrouter?.userMessage || 'Prompt not available yet.'}
                        </pre>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Four Columns */}
        <p id="arena-pane-hint" className="sr-only">
          Each model answer is its own region. Focus a region and press the left or right arrow key,
          or Home or End, to move between answers.
        </p>
        <div
          role="group"
          aria-label="Model answers"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 max-w-7xl mx-auto"
        >
          {PROVIDERS.map((prov, idx) => {
            const r = results[prov.id]
            const isFirstFinisher = firstFinisher === prov.id
            const isStillFighting = r.loading && firstFinisher && firstFinisher !== prov.id

            return (
              <section
                key={prov.id}
                data-arena-pane
                aria-labelledby={`arena-pane-title-${prov.id}`}
                aria-describedby="arena-pane-hint"
                tabIndex={0}
                onKeyDown={handlePaneKeyDown}
                className={`min-w-0 border ${prov.borderClass}
                    dark:bg-surface-card bg-white
                    shadow-panel flex flex-col battle-fade-in
                    transition-colors duration-300 overflow-hidden
                    focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2`}
                style={{
                  animationDelay: `${idx * 100}ms`,
                  '--glow-color': prov.glowHex,
                }}
              >
                <div
                  className={`flex flex-col flex-1 ${
                    r.loading ? 'battle-card-loading' : ''
                  } ${revealTriggered && !r.loading ? 'battle-card-reveal' : ''}`}
                >
                  {/* Column Header */}
                  <div className={`flex flex-wrap items-center gap-2 px-5 py-4 ${prov.headerBg}`}>
                    <Cpu size={16} className={`shrink-0 ${prov.textColor}`} />
                    <h2
                      id={`arena-pane-title-${prov.id}`}
                      className={`min-w-0 [overflow-wrap:anywhere] text-base font-bold ${prov.textColor} tracking-wide`}
                    >
                      {prov.label}
                    </h2>

                    <span
                      data-testid={`arena-status-${prov.id}`}
                      data-status={r.status}
                      className={`shrink-0 text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 border ${STATUS_STYLES[r.status]}`}
                    >
                      {STATUS_LABELS[r.status]}
                    </span>

                    {isFirstFinisher && (
                      <span className="shrink-0 flex items-center gap-1 text-[10px] font-bold text-zinc-300 bg-zinc-400/10 border border-zinc-400/30 px-2 py-0.5 battle-badge-pop">
                        <Zap size={10} />
                        First to finish!
                      </span>
                    )}

                    {!r.loading && r.status !== 'queued' && (
                      <div className="ml-auto flex shrink-0 items-center gap-2">
                        {r.duration && (
                          <span className="text-[11px] dark:text-text-muted text-gray-700 font-medium">
                            {(r.duration / 1000).toFixed(1)}s
                          </span>
                        )}
                        {canRun && (
                          <button
                            onClick={() => handleRetryProvider(prov.id)}
                            className={`p-1 ${prov.textColor} hover:bg-white/10 transition-colors`}
                            aria-label={`Retry ${prov.label}`}
                            title={`Retry ${prov.label}`}
                          >
                            <RefreshCw size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 p-5 overflow-y-auto max-h-[60vh]">
                    {r.status === 'queued' && (
                      <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
                        <Clock size={24} className="dark:text-text-muted text-gray-600" />
                        <span className="text-xs dark:text-text-muted text-gray-700 font-medium">
                          Queued — waiting for previous provider...
                        </span>
                      </div>
                    )}

                    {r.loading && (
                      <div className="flex flex-col items-center justify-center py-16 gap-3">
                        <Loader2 size={28} className={`animate-spin ${prov.loaderColor}`} />
                        <span className="text-xs dark:text-text-muted text-gray-700 font-medium">
                          {isStillFighting ? 'Still fighting...' : `${prov.label} is generating...`}
                        </span>
                        <div className="relative w-full max-w-[200px] h-1.5 bg-gray-800/60 overflow-hidden mt-1">
                          <div
                            className="battle-progress-fill"
                            style={{
                              background: `linear-gradient(90deg, transparent, ${prov.glowHex}, transparent)`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {r.error && (
                      <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
                        <div className="w-12 h-12 bg-zinc-500/10 flex items-center justify-center border border-zinc-500/20">
                          <AlertCircle size={24} className="text-zinc-400" />
                        </div>
                        <p className="text-xs dark:text-text-muted text-gray-700 max-w-xs font-medium">
                          {r.error}
                        </p>
                      </div>
                    )}

                    {r.content && (
                      <div className="markdown-output min-w-0 overflow-x-auto text-base dark:text-text-primary text-gray-900 leading-relaxed">
                        {shownAgent.outputType === 'markdown' ? (
                          <OutputMarkdown>{r.content}</OutputMarkdown>
                        ) : (
                          <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-sans">
                            {r.content}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pick Winner Button */}
                  {r.content && !r.loading && (
                    <div className="p-5 border-t dark:border-border border-gray-200/50">
                      <button
                        onClick={() => handlePickWinner(prov.id)}
                        className={`w-full flex items-center justify-center gap-2 px-4 py-3 
                          text-xs font-bold border-2 transition-all duration-200
                          battle-button-enter ${prov.btnBg}`}
                      >
                        <Trophy size={14} />
                        Pick Winner
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </main>
    </div>
  )
}
