import { useState, useEffect, useRef } from 'react'
import { missingApiKeyMessage, unusableApiKeysMessage } from '../lib/apiKeyMessages'
import { useTimedState } from '../lib/useTimedState'
import { useParams, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Zap,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  Check,
  RotateCcw,
  AlertCircle,
  ArrowRight,
  GitBranch,
  Square,
  CircleSlash,
} from 'lucide-react'
import { resolveAgentIcon } from '../lib/agentIcons'
import { useAgents } from '../lib/useAgents'
import OutputRenderer from '../components/OutputRenderer'
import ApiKeyBar from '../components/ApiKeyBar'
import RunRating from '../components/RunRating'
import RunTraces from '../components/RunTraces'
import { createTrace, recordStep, finalizeTrace } from '../lib/executionTrace'
import { useApiKey } from '../lib/useApiKey'
import { recordAnalyticsRun } from '../lib/useAnalytics'
import { runAgent } from '../lib/llmAdapter'
import { resolveAgentModel, MODEL_MAP } from '../lib/resolveAgentModel'
import { fetchWorkflowById, incrementUsage } from '../hooks/useWorkflows'
import {
  isConditionalStep,
  evaluateConditionalStep,
  validateConditionalStep,
} from '../lib/pipelineBranching'
import { exportWorkflowAsMarkdown } from '../lib/exportMarkdown'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { getGlobalKeys } from '../lib/globalKeys'

const STATUS_COLORS = {
  waiting: 'dark:text-text-muted text-gray-500',
  running: 'text-amber-700 dark:text-amber-300',
  done: 'text-emerald-700 dark:text-emerald-300',
  failed: 'text-red-700 dark:text-red-300',
  stopped: 'dark:text-text-secondary text-gray-600',
}

// Read a key saved by useApiKey for a provider other than the one currently
// selected in the top bar. Those values are stored as { key, expiresAt } JSON,
// with a legacy plaintext fallback.

function readSessionProviderKey(provider) {
  const storageKey = `oa_apikey_${provider}`
  let raw = null
  try {
    raw = sessionStorage.getItem(storageKey)
  } catch {
    // Blocked storage holds no usable key.
  }
  if (!raw) return ''
  try {
    const { key, expiresAt } = JSON.parse(raw)
    if (!key) return ''
    if (Number.isFinite(expiresAt) && Date.now() > expiresAt) {
      try {
        sessionStorage.removeItem(storageKey)
      } catch {
        // Ignore storage cleanup failures.
      }
      return ''
    }
    return key
  } catch {
    return raw
  }
}

function resolveStepKey(provider, currentProvider, currentKey) {
  if (provider === currentProvider) return currentKey
  return readSessionProviderKey(provider) || getGlobalKeys()[provider] || ''
}

// A step that is about to run again starts from a clean state. Finished steps
// ahead of it are left untouched so their outputs can be reused.
function resetStepForRerun(step) {
  if (step.kind === 'conditional') {
    return {
      ...step,
      status: 'waiting',
      conditionValue: null,
      branchLabel: null,
      error: null,
    }
  }
  return { ...step, status: 'waiting', output: null, error: null, retries: undefined }
}

// Build the execution list for a run that starts part-way through the chain.
// Steps before startIndex keep the state they finished with. Branch steps
// injected by a conditional that is going to be evaluated again are dropped,
// because the conditional will splice them back in at run time.
function buildResumeSteps(sourceSteps, startIndex) {
  const rerunConditionalIds = new Set(
    sourceSteps
      .slice(startIndex)
      .filter((step) => step.kind === 'conditional')
      .map((step) => step.stepDef?.id)
      .filter(Boolean)
  )

  const next = []
  sourceSteps.forEach((step, index) => {
    if (index < startIndex) {
      next.push({ ...step })
      return
    }
    if (step.parentConditionalId && rerunConditionalIds.has(step.parentConditionalId)) return
    next.push(resetStepForRerun(step))
  })
  return next
}

// Rebuild the chained input and the conditional template context from the
// steps that already finished, so a resumed run sees the values the original
// chain produced without calling the provider again.
function replayFinishedSteps(finishedSteps, input) {
  const context = { input, steps: {} }
  let currentInput = input

  for (const step of finishedSteps) {
    if (step.kind === 'conditional') {
      const conditionalId = step.stepDef?.id
      if (conditionalId && step.status === 'done' && step.branchLabel) {
        context.steps[conditionalId] = {
          ...(context.steps[conditionalId] ?? {}),
          branch: step.branchLabel,
        }
      }
      continue
    }
    if (step.status !== 'done' || step.output == null) continue
    currentInput = step.output
    context.steps[step.agentId] = { output: step.output }
    if (step.parentConditionalId) {
      context.steps[step.parentConditionalId] = {
        output: step.output,
        branch: step.branchLabel,
      }
    }
  }

  return { context, currentInput }
}

function StepStatusIcon({ status }) {
  if (status === 'waiting') return <Clock size={15} className={STATUS_COLORS.waiting} />
  if (status === 'running')
    return <Loader2 size={15} className="text-zinc-900 dark:text-white animate-spin" />
  if (status === 'done') return <CheckCircle2 size={15} className={STATUS_COLORS.done} />
  if (status === 'failed') return <XCircle size={15} className={STATUS_COLORS.failed} />
  if (status === 'stopped')
    return <CircleSlash size={15} className={STATUS_COLORS.stopped} aria-hidden="true" />
  return null
}

function CopyAllButton({ steps }) {
  const [copied, setCopied] = useTimedState(false)

  const handleCopy = async () => {
    const text = steps
      .filter((s) => s.status === 'done' && s.output)
      .map((s) => `=== ${s.agentName} ===\n\n${s.output}`)
      .join('\n\n---\n\n')

    try {
      await navigator.clipboard.writeText(text)
      setCopied(true, 2000)
    } catch {
      let ta
      try {
        ta = document.createElement('textarea')
        ta.value = text
        document.body.appendChild(ta)
        ta.select()
        if (document.execCommand('copy')) setCopied(true, 2000)
      } catch {
        // Fallback failed — keep the idle Copy button.
      } finally {
        ta?.remove()
      }
    }
  }

  return (
    <button
      onClick={handleCopy}
      className="flex items-center gap-1.5 h-8 px-3 text-sm font-medium transition-colors dark:bg-surface-card dark:border-border dark:text-text-secondary dark:hover:text-text-primary bg-white border border-gray-200 text-gray-600 hover:text-gray-900"
    >
      {copied ? <Check size={14} className="text-zinc-400" /> : <Copy size={14} />}
      {copied ? 'Copied!' : 'Copy All Outputs'}
    </button>
  )
}

export default function WorkflowRunner() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()

  const { provider, setProvider, apiKey, setApiKey, saveForSession, setSaveForSession } =
    useApiKey()

  const [workflow, setWorkflow] = useState(location.state?.workflow ?? null)
  const [loadingWorkflow, setLoadingWorkflow] = useState(!location.state?.workflow)
  const [fetchError, setFetchError] = useState(null)

  const [userInput, setUserInput] = useState(location.state?.initialInput ?? '')
  const [running, setRunning] = useState(false)
  const [steps, setSteps] = useState([])
  const [allDone, setAllDone] = useState(false)
  const [hasRun, setHasRun] = useState(false)
  // Set when the user stopped the chain. A stopped run is neither done nor
  // failed: finished steps keep their output and nothing after them runs.
  const [stopped, setStopped] = useState(false)
  // Null means "use the default start step for this run's outcome". Set only
  // when the user picks a different step in the resume control.
  const [resumeFrom, setResumeFrom] = useState(null)
  const [keyError, setKeyError] = useState(null)
  const runControllerRef = useRef(null)
  const [traceVersion, setTraceVersion] = useState(0)

  // Leaving the page stops the chain instead of letting it keep spending in
  // the background.
  useEffect(() => () => runControllerRef.current?.abort(), [])
  useDocumentTitle(workflow?.title ? `Run ${workflow.title}` : 'Run Workflow')

  // Fetch workflow if not passed via state
  useEffect(() => {
    if (workflow) return
    if (!id || id === 'preview') {
      setFetchError('Workflow not found.')
      setLoadingWorkflow(false)
      return
    }
    fetchWorkflowById(id).then(({ data, error }) => {
      if (error || !data) {
        setFetchError('Could not load workflow.')
      } else {
        setWorkflow(data)
      }
      setLoadingWorkflow(false)
    })
  }, [id])

  const { agents } = useAgents()

  // Build the initial (pre-run) step list. Conditional entries render as a
  // single branch node; their selected branch expands at run time.
  const buildInitialSteps = (workflowDef, agentList) =>
    (workflowDef.agents ?? []).map((entry) => {
      if (isConditionalStep(entry)) {
        return {
          kind: 'conditional',
          stepDef: entry,
          branches: entry.branches,
          agentId: entry.id ?? 'conditional',
          agentName: entry.id ? `Branch: ${entry.id}` : 'Conditional Branch',
          agent: null,
          status: 'waiting',
          output: null,
          error: null,
          conditionValue: null,
          branchLabel: null,
        }
      }
      const agent = agentList.find((a) => a.id === entry)
      return {
        kind: 'agent',
        agentId: entry,
        agentName: agent?.name ?? entry,
        agent,
        status: 'waiting',
        output: null,
        error: null,
      }
    })

  // Initialize step states when workflow is ready
  useEffect(() => {
    if (!workflow) return
    setSteps(buildInitialSteps(workflow, agents))
  }, [workflow, agents])

  // Run the chain from startIndex. Starting at 0 rebuilds every step; starting
  // later keeps the finished steps ahead of it and reuses their outputs, so a
  // retry or a resume never pays for the steps that already succeeded.
  const runChain = async (startIndex = 0) => {
    if (!workflow || running) return
    const trimmedInput = userInput.trim()
    if (startIndex === 0 && !trimmedInput) return
    if (!apiKey) return
    if (startIndex > 0 && startIndex >= steps.length) return

    let execSteps
    let context
    let currentInput

    if (startIndex === 0) {
      // Rebuild from the workflow definition so branch steps injected by a
      // previous run are dropped before this run starts.
      execSteps = buildInitialSteps(workflow, agents)
      // Pipeline context available to condition templates:
      // { input, steps: { <stepId>: { output, branch? } } }
      context = { input: trimmedInput, steps: {} }
      currentInput = trimmedInput
    } else {
      execSteps = buildResumeSteps(steps, startIndex)
      const replay = replayFinishedSteps(steps.slice(0, startIndex), trimmedInput)
      context = replay.context
      currentInput = replay.currentInput
    }

    // Check keys before anything is paid for. Conditional branches are not
    // checked here: which one runs depends on output that does not exist yet.
    const missingProviders = new Set()
    for (const step of execSteps.slice(startIndex)) {
      if (step.kind !== 'agent' || !step.agent) continue
      const stepProvider = step.agent.provider === 'any' ? provider : step.agent.provider
      if (!resolveStepKey(stepProvider, provider, apiKey)) missingProviders.add(stepProvider)
    }
    if (missingProviders.size > 0) {
      setKeyError(unusableApiKeysMessage([...missingProviders]))
      return
    }

    const controller = new AbortController()
    runControllerRef.current = controller
    setKeyError(null)
    setRunning(true)
    setAllDone(false)
    setStopped(false)
    setHasRun(true)
    setResumeFrom(null)
    const trace = createTrace({ workflowId: workflow.id, workflowTitle: workflow.title })
    setSteps(execSteps)

    let failed = false
    let wasStopped = false
    let i = startIndex

    const syncSteps = () => setSteps([...execSteps])

    while (i < execSteps.length) {
      if (controller.signal.aborted) {
        wasStopped = true
        break
      }
      const step = { ...execSteps[i], input: currentInput, durationMs: 0 }
      execSteps[i] = step

      if (step.kind === 'conditional') {
        const problems = validateConditionalStep(step.stepDef, workflow.agents)
        const { conditionValue, branchLabel, branchAgents } = evaluateConditionalStep(
          step.stepDef,
          context
        )

        if (!branchLabel) {
          execSteps[i] = {
            ...step,
            status: 'failed',
            conditionValue,
            error:
              problems[0] ??
              `No branch matched "${conditionValue}" and no default branch is defined.`,
          }
          syncSteps()
          failed = true
          break
        }

        // Exactly one branch executes: splice its agents in right after this node
        const branchSteps = branchAgents.map((agentId) => {
          const agent = agents.find((a) => a.id === agentId)
          return {
            kind: 'agent',
            agentId,
            agentName: agent?.name ?? agentId,
            agent,
            status: 'waiting',
            output: null,
            error: null,
            branchLabel,
            parentConditionalId: step.stepDef.id,
          }
        })
        execSteps[i] = { ...step, status: 'done', conditionValue, branchLabel }
        execSteps.splice(i + 1, 0, ...branchSteps)
        syncSteps()
        i += 1
        continue
      }

      if (!step.agent) {
        execSteps[i] = {
          ...step,
          status: 'failed',
          error: `Agent "${step.agentId}" not found in registry.`,
        }
        syncSteps()
        failed = true
        break
      }

      execSteps[i] = { ...step, status: 'running' }
      syncSteps()

      const actualProvider = step.agent.provider === 'any' ? provider : step.agent.provider

      const keyToUse = resolveStepKey(actualProvider, provider, apiKey)

      if (!keyToUse) {
        execSteps[i] = {
          ...execSteps[i],
          status: 'failed',
          error: missingApiKeyMessage({
            provider: actualProvider,
            nextStep: 'Add it in Settings and retry the workflow.',
          }),
        }
        syncSteps()
        failed = true
        break
      }

      const model = resolveAgentModel(step.agent, actualProvider)

      const startedAt = Date.now()
      try {
        const result = await runAgent(
          {
            provider: actualProvider,
            model,
            apiKey: keyToUse,
            systemPrompt: step.agent.systemPrompt,
            userMessage: currentInput,
          },
          { signal: controller.signal }
        )
        execSteps[i] = {
          ...execSteps[i],
          status: 'done',
          durationMs: Date.now() - startedAt,
          output: result.content,
          retries: result.retries ?? [],
        }
        syncSteps()
        recordAnalyticsRun({
          agentId: step.agent.id,
          agentName: step.agent.name,
          category: step.agent.category,
          provider: actualProvider,
          model,
          duration: result.duration,
        })
        currentInput = result.content // pass output to next step

        // Expose this step's output to later condition templates. Branch
        // output also merges under the parent conditional's id.
        context.steps[step.agentId] = { output: result.content }
        if (step.parentConditionalId) {
          context.steps[step.parentConditionalId] = {
            output: result.content,
            branch: step.branchLabel,
          }
        }
      } catch (err) {
        execSteps[i] = { ...execSteps[i], durationMs: Date.now() - startedAt }
        if (controller.signal.aborted) {
          // The user stopped the chain while this step was in flight.
          execSteps[i] = { ...execSteps[i], status: 'stopped', retries: err.retries ?? [] }
          syncSteps()
          wasStopped = true
          break
        }
        execSteps[i] = {
          ...execSteps[i],
          status: 'failed',
          // A rejected key is thrown without a message; its detail can quote the key.
          error: err.message || `The API key for ${actualProvider} was rejected.`,
          retries: err.retries ?? [],
        }
        syncSteps()
        failed = true
        break
      }

      i += 1
    }

    if (runControllerRef.current === controller) runControllerRef.current = null

    for (const step of execSteps.slice(startIndex)) {
      if (!['done', 'failed', 'stopped'].includes(step.status)) continue
      recordStep(trace, {
        ...step,
        stepName: step.agentName,
        stepType: step.kind,
        output: step.kind === 'conditional' ? step.branchLabel : step.output,
      })
    }
    finalizeTrace(trace, {
      status: wasStopped ? 'stopped' : failed ? 'failed' : 'done',
      finalOutput: wasStopped || failed ? null : currentInput,
    })
    setTraceVersion((version) => version + 1)

    if (wasStopped) {
      setStopped(true)
    } else if (!failed) {
      setAllDone(true)
      // Increment usage count if workflow is persisted
      if (workflow?.id) {
        await incrementUsage(workflow.id)
      }
    }

    setRunning(false)
  }

  const handleRun = () => runChain(0)

  const handleRetryStep = (index) => runChain(index)

  const handleStop = () => {
    runControllerRef.current?.abort()
  }

  const handleRunAgain = () => {
    setKeyError(null)
    setAllDone(false)
    setStopped(false)
    setHasRun(false)
    setResumeFrom(null)
    // Rebuild from the definition so previously injected branch steps are removed
    setSteps(buildInitialSteps(workflow, agents))
  }

  // Loading workflow from Supabase
  if (loadingWorkflow) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 animate-fade-in">
        <Loader2 size={24} className="animate-spin text-zinc-900 dark:text-white" />
        <p className="text-sm dark:text-text-secondary text-gray-500">Loading workflow...</p>
      </div>
    )
  }

  if (fetchError) {
    return (
      <div className="max-w-xl mx-auto text-center py-20 animate-fade-in">
        <AlertCircle size={28} className="text-zinc-400 mx-auto mb-3" />
        <p className="text-sm dark:text-text-secondary text-gray-500 mb-4">{fetchError}</p>
        <button
          onClick={() => navigate('/workflows')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-900 dark:text-white hover:text-zinc-700 dark:hover:text-zinc-200"
        >
          <ArrowLeft size={14} /> Back to Library
        </button>
      </div>
    )
  }

  const failedIndex = steps.findIndex((s) => s.status === 'failed')
  const hasFailed = failedIndex >= 0
  const completedCount = steps.filter((s) => s.kind !== 'conditional' && s.status === 'done').length
  const agentStepCount = steps.filter((s) => s.kind !== 'conditional').length

  // The furthest step a resume can start at: the first one that has not
  // finished, or the last step when everything is done. Starting later would
  // skip a step that never ran and leave it stuck in "waiting".
  const firstUnfinishedIndex = steps.findIndex((s) => s.status !== 'done')
  const maxResumeIndex =
    steps.length === 0 ? 0 : firstUnfinishedIndex >= 0 ? firstUnfinishedIndex : steps.length - 1
  const defaultResumeIndex =
    failedIndex >= 0 ? failedIndex : firstUnfinishedIndex >= 0 ? firstUnfinishedIndex : 0
  const selectedResumeIndex = Math.min(resumeFrom ?? defaultResumeIndex, maxResumeIndex)
  const showResumePanel = hasRun && !running && steps.length > 1 && maxResumeIndex > 0
  const resumeSummary =
    selectedResumeIndex === 0
      ? 'All steps will run again, starting with your input.'
      : selectedResumeIndex === 1
        ? 'Step 1 keeps its result and is reused. Step 2 and the steps after it will run again.'
        : `Steps 1–${selectedResumeIndex} keep their results and are reused. Step ${selectedResumeIndex + 1} and the steps after it will run again.`
  const canResume = !running && !!apiKey && (selectedResumeIndex > 0 || !!userInput.trim())

  return (
    <div className="max-w-2xl mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <button
          onClick={() => navigate(-1)}
          className="p-1.5 transition-colors dark:hover:bg-surface-hover dark:text-text-secondary hover:bg-gray-100 text-gray-500"
          aria-label="Back"
        >
          <ArrowLeft size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary [overflow-wrap:anywhere]">
            {workflow?.title ?? 'Run Workflow'}
          </h1>
          <div className="flex items-center gap-1 mt-0.5 flex-wrap">
            {steps.map((step, i) => (
              <span key={step.agentId + i} className="flex min-w-0 items-center gap-1">
                <span className="text-[11px] dark:text-text-muted text-gray-400 [overflow-wrap:anywhere]">
                  {step.agentName}
                </span>
                {i < steps.length - 1 && (
                  <ArrowRight size={10} className="dark:text-text-muted text-gray-400" />
                )}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* API Key Bar */}
      <ApiKeyBar
        provider={provider}
        setProvider={setProvider}
        apiKey={apiKey}
        setApiKey={setApiKey}
        saveForSession={saveForSession}
        setSaveForSession={setSaveForSession}
        agentProvider="any"
        model={MODEL_MAP[provider] || MODEL_MAP.openai}
        setModel={() => {}}
      />

      {/* Input */}
      <div className="mb-4">
        <label
          htmlFor="workflow-input"
          className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1.5"
        >
          Your Input <span className="text-zinc-400">*</span>
          <span className="ml-1 dark:text-text-muted text-gray-400 font-normal">
            — passed to the first agent, then chained through each step
          </span>
        </label>
        <textarea
          id="workflow-input"
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          placeholder="Paste your main input here. The first agent will process this, and each subsequent agent receives the previous output."
          rows={4}
          disabled={running}
          className="w-full px-3 py-2.5 border text-sm transition-all resize-y dark:bg-surface-card dark:border-border dark:text-text-primary dark:placeholder-text-muted bg-white border-gray-200 text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-zinc-500/40 focus:border-zinc-500 disabled:opacity-60 disabled:cursor-not-allowed"
        />
      </div>

      {/* Run Button */}
      <div className="flex flex-wrap items-center gap-3 mb-8">
        {!hasRun || allDone || hasFailed || stopped ? (
          <button
            id="run-workflow-btn"
            onClick={
              hasRun && hasFailed
                ? () => handleRetryStep(failedIndex)
                : hasRun && (allDone || stopped)
                  ? handleRunAgain
                  : handleRun
            }
            disabled={!apiKey || running || (!hasRun && !userInput.trim())}
            className="flex items-center gap-2 h-8 px-3 text-sm font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-200 active:scale-[0.98]"
          >
            {running ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                Running...
              </>
            ) : hasRun && hasFailed ? (
              <>
                <RotateCcw size={15} />
                Retry step {failedIndex + 1}
              </>
            ) : hasRun && (allDone || stopped) ? (
              <>
                <RotateCcw size={15} />
                Run Again
              </>
            ) : (
              <>
                <Zap size={15} />
                Run Workflow
              </>
            )}
          </button>
        ) : (
          <>
            <button
              disabled
              className="flex items-center gap-2 h-8 px-3 text-sm font-semibold bg-black text-white dark:bg-white dark:text-black opacity-40 cursor-not-allowed"
            >
              <Loader2 size={15} className="animate-spin" />
              Running...
            </button>
            {running && (
              <button
                type="button"
                onClick={handleStop}
                className="flex items-center gap-1.5 h-8 px-3 text-sm font-medium transition-colors dark:bg-surface-card dark:border-border dark:text-text-secondary dark:hover:text-text-primary bg-white border border-gray-200 text-gray-700 hover:text-gray-900"
              >
                <Square size={13} aria-hidden="true" />
                Stop workflow
              </button>
            )}
          </>
        )}

        {(allDone || (stopped && completedCount > 0)) && (
          <>
            <CopyAllButton steps={steps} />
            <button
              onClick={() => exportWorkflowAsMarkdown(workflow?.title ?? 'workflow', steps)}
              className="flex items-center gap-1.5 h-8 px-3 text-sm font-medium transition-colors dark:bg-surface-card dark:border-border dark:text-text-secondary dark:hover:text-text-primary bg-white border border-gray-200 text-gray-600 hover:text-gray-900"
            >
              Export as Markdown
            </button>
          </>
        )}
      </div>

      {keyError && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 mb-4 bg-zinc-500/10 border border-zinc-500/20"
        >
          <AlertCircle
            size={14}
            className="text-zinc-400 flex-shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-xs dark:text-text-secondary text-gray-700">{keyError}</p>
        </div>
      )}

      {/* Stopped summary: announced, and kept apart from the failure styling */}
      <div role="status" aria-live="polite">
        {stopped && (
          <div className="flex items-start gap-2 p-3 mb-4 border dark:bg-surface-card dark:border-border bg-gray-50 border-gray-200">
            <CircleSlash
              size={14}
              className="flex-shrink-0 mt-0.5 dark:text-text-secondary text-gray-600"
              aria-hidden="true"
            />
            <p className="text-xs dark:text-text-secondary text-gray-700">
              Workflow stopped after {completedCount} of {agentStepCount}{' '}
              {agentStepCount === 1 ? 'step' : 'steps'}.{' '}
              {completedCount > 0
                ? 'Output from the completed steps is kept below.'
                : 'No step had finished, so there is no output to keep.'}
            </p>
          </div>
        )}
      </div>

      {/* Resume from a chosen step: earlier finished steps are reused, the
          chosen step and the ones after it run again. */}
      {showResumePanel && (
        <div className="mb-4 p-3 border dark:bg-surface-card dark:border-border bg-gray-50 border-gray-200">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0">
              <label
                htmlFor="resume-from-step"
                className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1.5"
              >
                Start from step
              </label>
              <select
                id="resume-from-step"
                value={String(selectedResumeIndex)}
                onChange={(e) => setResumeFrom(Number(e.target.value))}
                aria-describedby="resume-step-summary"
                className="h-8 px-2 text-xs border transition-colors dark:bg-surface-card dark:border-border dark:text-text-primary bg-white border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-zinc-500/40 focus:border-zinc-500"
              >
                {steps.map((step, index) => (
                  <option
                    key={step.agentId + index}
                    value={String(index)}
                    disabled={index > maxResumeIndex}
                  >
                    Step {index + 1} —{' '}
                    {step.kind === 'conditional' ? 'Conditional branch' : step.agentName}
                    {index > maxResumeIndex ? ' (unavailable until earlier steps finish)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => handleRetryStep(selectedResumeIndex)}
              disabled={!canResume}
              className="flex items-center gap-1.5 h-8 px-3 text-sm font-medium transition-colors dark:bg-surface-card dark:border-border dark:text-text-secondary dark:hover:text-text-primary bg-white border border-gray-200 text-gray-700 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Resume from step {selectedResumeIndex + 1}
            </button>
          </div>
          <p
            id="resume-step-summary"
            aria-live="polite"
            className="mt-2 text-[11px] dark:text-text-secondary text-gray-600"
          >
            {resumeSummary}
          </p>
        </div>
      )}

      {/* Steps */}
      {hasRun && (
        <div className="space-y-4">
          {steps.map((step, index) => {
            const IconComponent =
              step.kind === 'conditional' ? GitBranch : resolveAgentIcon(step.agent?.icon)
            return (
              <div
                key={step.agentId + index}
                className=" border transition-all duration-200 animate-fade-in dark:bg-surface-card dark:border-border bg-white border-gray-200"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                {/* Step Header */}
                <div className="flex items-center gap-3 p-3 border-b dark:border-border border-gray-100">
                  <div className="flex items-center justify-center w-5 h-5 bg-zinc-500/10 text-[10px] font-bold text-zinc-600 dark:text-zinc-300 flex-shrink-0">
                    {index + 1}
                  </div>
                  <div className="w-7 h-7 bg-zinc-500/10 flex items-center justify-center flex-shrink-0">
                    <IconComponent size={13} className="text-zinc-600 dark:text-zinc-300" />
                  </div>
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 text-sm font-medium dark:text-text-primary text-gray-900 [overflow-wrap:anywhere]">
                      {step.agentName}
                    </span>
                    {step.branchLabel && step.kind !== 'conditional' && (
                      <span className="max-w-full [overflow-wrap:anywhere] px-1.5 py-0.5 text-[10px] font-medium bg-zinc-500/10 text-zinc-900 dark:text-white">
                        {step.branchLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <StepStatusIcon status={step.status} />
                    <span
                      className={`text-[11px] font-medium capitalize ${STATUS_COLORS[step.status] || ''}`}
                    >
                      {step.status}
                    </span>
                  </div>
                </div>

                {/* Step Body */}
                {step.retries?.length > 0 && (
                  <div className="px-4 pt-3">
                    <p className="text-[11px] dark:text-text-muted text-gray-400">
                      Retried {step.retries.length} time{step.retries.length === 1 ? '' : 's'}
                      {` (${step.retries.map((retry) => retry.status).join(', ')})`}
                    </p>
                  </div>
                )}

                {step.status === 'running' && (
                  <div className="p-4 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 size={14} className="animate-spin text-zinc-900 dark:text-white" />
                      <span className="text-xs dark:text-text-secondary text-gray-500">
                        Processing...
                      </span>
                    </div>
                  </div>
                )}

                {step.kind === 'conditional' && step.status === 'done' && (
                  <div className="p-4">
                    <div className="flex items-start gap-2 p-3 bg-zinc-500/5 border border-zinc-500/20">
                      <GitBranch
                        size={14}
                        className="text-zinc-900 dark:text-white flex-shrink-0 mt-0.5"
                      />
                      <p className="text-xs dark:text-text-secondary text-gray-600">
                        Condition resolved to{' '}
                        <span className="font-semibold text-zinc-900 dark:text-white">
                          "{step.conditionValue}"
                        </span>
                        , taking the{' '}
                        <span className="font-semibold text-zinc-900 dark:text-white">
                          {step.branchLabel}
                        </span>{' '}
                        branch.
                      </p>
                    </div>
                  </div>
                )}

                {step.kind === 'conditional' && step.branches && (
                  <div className="p-4 border-t dark:border-border border-gray-100">
                    <p className="text-xs font-semibold dark:text-text-secondary text-gray-700 mb-3">
                      Branch Paths (Labeled Edges):
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {Object.entries(step.branches).map(([label, agents]) => (
                        <div
                          key={label}
                          className={`p-3 text-xs transition-colors flex items-start gap-2 ${
                            label === step.branchLabel && step.status === 'done'
                              ? 'bg-zinc-900/10 border border-zinc-900 text-zinc-900 dark:bg-white/10 dark:border-white dark:text-white'
                              : 'bg-gray-50 dark:bg-surface-secondary border border-gray-200 dark:border-border text-gray-700 dark:text-text-secondary'
                          }`}
                        >
                          <div className="flex-shrink-0 mt-0.5">
                            <div className="w-2 h-2 bg-current" />
                          </div>
                          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            <div className="font-medium">
                              {label === 'default' ? 'Default' : label}
                            </div>
                            <div className="text-[10px] opacity-75 mt-1">
                              {Array.isArray(agents) && agents.length > 0
                                ? agents.join(' → ')
                                : 'No agents'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {step.status === 'done' && step.output && (
                  <div className="p-4">
                    <OutputRenderer
                      content={step.output}
                      outputType={step.agent?.outputType ?? 'text'}
                      agentName={step.agentName}
                    />
                    <RunRating agentId={step.agent?.id} />
                  </div>
                )}

                {step.status === 'failed' && step.error && (
                  <div className="p-4">
                    <div className="flex items-start gap-2 p-3 bg-zinc-500/10 border border-zinc-500/20">
                      <AlertCircle size={14} className="text-zinc-400 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-medium text-zinc-400 mb-1">Step failed</p>
                        <p className="text-xs text-zinc-400/80">{step.error}</p>
                      </div>
                    </div>
                    <p className="mt-3 text-[11px] dark:text-text-secondary text-gray-600">
                      {index === 0
                        ? 'This step and the steps after it will run again. Nothing before it is reused.'
                        : index === 1
                          ? 'Step 1 keeps its output and is reused. Step 2 and the steps after it will run again.'
                          : `Steps 1–${index} keep their output and are reused. Step ${index + 1} and the steps after it will run again.`}
                    </p>
                    <button
                      onClick={handleRunAgain}
                      className="mt-3 flex items-center gap-1.5 text-xs font-medium text-zinc-900 dark:text-white hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                    >
                      <RotateCcw size={12} />
                      Retry from start
                    </button>
                  </div>
                )}

                {step.status === 'stopped' && (
                  <div className="px-4 py-3">
                    <p className="text-[11px] dark:text-text-secondary text-gray-600">
                      Stopped before this step finished. Its partial response was discarded.
                    </p>
                  </div>
                )}

                {step.status === 'waiting' && (
                  <div className="px-4 py-3">
                    <p className="text-[11px] dark:text-text-muted text-gray-400">
                      {stopped
                        ? 'Not run: the workflow was stopped.'
                        : 'Waiting for previous step...'}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* All done banner */}
      {allDone && (
        <div className="mt-6 p-4 border bg-zinc-500/10 border-zinc-500/20 animate-fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-zinc-400" />
            <span className="text-sm font-medium text-zinc-400">
              Workflow complete! All {steps.length} steps finished successfully.
            </span>
          </div>
        </div>
      )}

      <RunTraces
        workflowId={workflow?.id ?? null}
        workflowTitle={workflow?.title ?? ''}
        version={traceVersion}
      />
    </div>
  )
}
