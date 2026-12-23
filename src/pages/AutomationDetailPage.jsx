import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  Clock,
  Play,
  Trash2,
  ToggleLeft,
  ToggleRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Zap,
  ShieldCheck,
  Mail,
  Edit3,
  Calendar,
  Layers,
  FileText,
  Download,
  Copy,
  Check,
  Loader2,
  RefreshCw,
  Send,
  CalendarX,
  SkipForward,
} from 'lucide-react'
import {
  getAutomation,
  getRunsForAutomation,
  toggleAutomation,
  deleteAutomation,
  runAutomationNow,
  sendResendNotification,
  deleteRun,
  clearRunsForAutomation,
  downloadRunsArchive,
  getEmailLogs,
} from '../lib/automationsService'
import {
  AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE,
  AUTOMATION_RUN_HISTORY_LIMITS,
  AUTOMATION_STORAGE_ERROR_EVENT,
} from '../lib/automationHistoryRetention'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import AutomationRunDrawer from '../components/AutomationRunDrawer'
import CreateAutomationModal from '../components/CreateAutomationModal'
import {
  MISSED_RUN_POLICIES,
  describeUnexecutedRun,
  isUnexecutedRun,
  normalizeMissedPolicy,
  summarizeHistory,
} from '../lib/missedRuns'

export default function AutomationDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [automation, setAutomation] = useState(null)
  const [runs, setRuns] = useState([])
  const [emailLogs, setEmailLogs] = useState([])
  const [activeTab, setActiveTab] = useState('history') // history | config | emails
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('')
  const tabOrder = ['history', 'config', 'emails']
  const tabLabels = {
    history: 'Execution History',
    config: 'Agent Configuration',
    emails: 'Email & Delivery Logs',
  }

  const selectTab = (nextTab) => {
    setActiveTab(nextTab)
    setSelectionAnnouncement(`Showing ${tabLabels[nextTab]} tab.`)
  }

  const handleTabKeyDown = (event, index) => {
    let nextIndex = index
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabOrder.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabOrder.length) % tabOrder.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = tabOrder.length - 1
    else return

    event.preventDefault()
    const nextTab = tabOrder[nextIndex]
    selectTab(nextTab)
    requestAnimationFrame(() => document.getElementById(`automation-tab-${nextTab}`)?.focus())
  }
  const [isRunning, setIsRunning] = useState(false)
  const [selectedRun, setSelectedRun] = useState(null)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [testEmailSending, setTestEmailSending] = useState(false)
  const [testEmailStatus, setTestEmailStatus] = useState('')
  const [storageError, setStorageError] = useState(null)
  const [historyStatus, setHistoryStatus] = useState('')
  const [clearConfirmSource, setClearConfirmSource] = useState(null)

  useDocumentTitle(automation ? `${automation.name} - Automation` : 'Automation Details')

  const reloadData = () => {
    const item = getAutomation(id)
    if (!item) {
      // not found, could navigate back
      return
    }
    setAutomation(item)
    setRuns(getRunsForAutomation(id))
    setEmailLogs(getEmailLogs().filter((e) => e.automationName === item.name || !e.automationName))
  }

  useEffect(() => {
    reloadData()
    const interval = setInterval(reloadData, 4000)
    const handleStorageError = (event) => {
      const detail = event?.detail
      if (!detail?.message) return
      setStorageError({ reason: detail.reason || 'storage', message: detail.message })
    }
    window.addEventListener(AUTOMATION_STORAGE_ERROR_EVENT, handleStorageError)
    return () => {
      clearInterval(interval)
      window.removeEventListener(AUTOMATION_STORAGE_ERROR_EVENT, handleStorageError)
    }
  }, [id])

  if (!automation) {
    return (
      <div className="max-w-4xl mx-auto py-16 text-center animate-fade-in">
        <h2 className="text-lg font-bold dark:text-white text-gray-900 mb-2">
          Automation Not Found
        </h2>
        <p className="text-xs text-gray-500 mb-6">
          The requested automation may have been deleted or does not exist.
        </p>
        <Link
          to="/automations"
          className="h-8 px-3 text-xs font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
        >
          Return to Automations
        </Link>
      </div>
    )
  }

  const handleRunNow = async () => {
    setIsRunning(true)
    try {
      const finished = await runAutomationNow(automation.id)
      setSelectedRun(finished)
    } catch (err) {
      alert(err.message || 'Execution failed')
    } finally {
      setIsRunning(false)
      reloadData()
    }
  }

  const handleToggle = async () => {
    const wasEnabled = Boolean(automation.enabled)
    await toggleAutomation(automation.id)
    reloadData()
    setSelectionAnnouncement(wasEnabled ? 'Autopilot paused.' : 'Autopilot resumed.')
  }

  const handleDelete = async () => {
    if (confirm('Are you sure you want to delete this automation and all its run history?')) {
      await deleteAutomation(automation.id)
      navigate('/automations')
    }
  }

  const handleSendTestEmail = async () => {
    if (!automation.notificationEmail) {
      alert('Please configure a recipient email first by editing this automation.')
      return
    }
    setTestEmailSending(true)
    setTestEmailStatus('')
    try {
      await sendResendNotification({
        to: automation.notificationEmail,
        automationName: automation.name,
        agentName: automation.agentName,
        output:
          'This is a test notification report from Open Agents Hub Scheduled Automations autopilot.',
        status: 'success',
        duration: 1200,
      })
      setTestEmailStatus('Test email dispatched successfully via Resend!')
      setTimeout(() => setTestEmailStatus(''), 4000)
      reloadData()
    } catch (e) {
      setTestEmailStatus('Failed to send test email.')
    } finally {
      setTestEmailSending(false)
    }
  }

  const handleDeleteRun = (runId, e) => {
    e.stopPropagation()
    deleteRun(runId)
    reloadData()
  }

  const handleArchiveHistory = () => {
    const result = downloadRunsArchive({
      automationId: automation.id,
      automationName: automation.name,
    })
    if (result?.ok) {
      setHistoryStatus(
        `Archived ${result.count} ${result.count === 1 ? 'run' : 'runs'} to ${result.filename}.`
      )
    } else {
      setHistoryStatus(result?.message || 'Automation history could not be archived.')
    }
  }

  const handleClearHistory = () => {
    const result = clearRunsForAutomation(automation.id)
    setClearConfirmSource(null)
    if (result?.ok) {
      setStorageError(null)
      setHistoryStatus(
        `Cleared ${result.removed} saved ${result.removed === 1 ? 'run' : 'runs'} for this automation.`
      )
      setSelectedRun(null)
      reloadData()
    } else {
      setHistoryStatus('')
      setStorageError({
        reason: result?.reason || 'storage',
        message: result?.message || AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE,
      })
      reloadData()
    }
  }

  // Stats calculation. Missed and skipped windows did not run, so they are not part of these.
  const executedRuns = runs.filter((r) => !isUnexecutedRun(r))
  const history = summarizeHistory(runs)
  const missedPolicy = MISSED_RUN_POLICIES.find(
    (p) => p.value === normalizeMissedPolicy(automation.missedPolicy)
  )
  const totalRuns = executedRuns.length
  const successfulRuns = executedRuns.filter((r) => r.status === 'success').length
  const successRate = totalRuns > 0 ? Math.round((successfulRuns / totalRuns) * 100) : 100
  const avgDuration =
    totalRuns > 0
      ? (
          executedRuns.reduce((acc, cur) => acc + (cur.duration || 0), 0) /
          totalRuns /
          1000
        ).toFixed(2)
      : '0.00'

  const formatDate = (ts) => {
    if (!ts) return '—'
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-fade-in pb-16">
      {/* Top Breadcrumb */}
      <div>
        <Link
          to="/automations"
          className="inline-flex items-center gap-2 text-xs font-semibold text-gray-500 hover:text-black dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Back to All Automations</span>
        </Link>
      </div>

      {/* Hero Header Card */}
      <div className="p-6 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 bg-zinc-500/10 flex items-center justify-center text-zinc-600 dark:text-zinc-300 shrink-0">
              <Clock size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary">
                  {automation.name}
                </h1>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 uppercase ${
                    automation.enabled
                      ? 'bg-zinc-500/15 text-zinc-500'
                      : 'bg-gray-200 dark:bg-gray-800 text-gray-500'
                  }`}
                >
                  {automation.enabled ? 'Active' : 'Paused'}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 bg-zinc-500/10 text-zinc-900 dark:text-white">
                  {automation.schedule} ({automation.cron})
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1 text-xs text-gray-500 dark:text-gray-400 flex-wrap">
                <Link
                  to={`/agent/${automation.agentId}`}
                  className="font-semibold text-zinc-900 dark:text-white hover:underline"
                >
                  {automation.agentName}
                </Link>
                <span>•</span>
                <span className="font-mono text-[11px]">
                  {automation.provider} ({automation.model})
                </span>
                <span>•</span>
                <span>Created {new Date(automation.createdAt).toLocaleDateString()}</span>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleRunNow}
              disabled={isRunning}
              className="h-8 px-3 text-xs font-bold text-white bg-zinc-500 hover:bg-zinc-400 shadow-panel transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              {isRunning ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              <span>{isRunning ? 'Running Agent...' : 'Run Autopilot Now'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggle}
              aria-label={automation.enabled ? 'Pause Autopilot' : 'Resume Autopilot'}
              aria-pressed={Boolean(automation.enabled)}
              className="p-2 border dark:border-border border-gray-200 hover:bg-gray-50 dark:hover:bg-surface-hover text-gray-600 dark:text-gray-300 transition-colors"
              title={automation.enabled ? 'Pause Autopilot' : 'Resume Autopilot'}
            >
              {automation.enabled ? (
                <ToggleRight size={20} className="text-zinc-900 dark:text-white" />
              ) : (
                <ToggleLeft size={20} />
              )}
            </button>

            <button
              onClick={() => setIsEditModalOpen(true)}
              className="px-3 py-2 text-xs font-semibold border dark:border-border border-gray-200 hover:bg-gray-50 dark:hover:bg-surface-hover text-gray-700 dark:text-gray-300 transition-colors flex items-center gap-1"
            >
              <Edit3 size={13} />
              <span>Edit</span>
            </button>

            <button
              onClick={handleDelete}
              className="p-2 border border-zinc-500/20 text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-500/10 transition-colors"
              title="Delete Automation"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {/* Quick Stats Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t dark:border-border/60 border-gray-100">
          <div className="p-3 dark:bg-surface-hover/50 bg-gray-50">
            <span className="text-[10px] font-semibold uppercase text-gray-400">Total Runs</span>
            <p className="text-lg font-bold dark:text-white text-gray-900 tabular-nums">
              {totalRuns}
            </p>
          </div>
          <div className="p-3 dark:bg-surface-hover/50 bg-gray-50">
            <span className="text-[10px] font-semibold uppercase text-gray-400">Success Rate</span>
            <p className="text-lg font-bold text-zinc-500 tabular-nums">{successRate}%</p>
          </div>
          <div className="p-3 dark:bg-surface-hover/50 bg-gray-50">
            <span className="text-[10px] font-semibold uppercase text-gray-400">Avg Duration</span>
            <p className="text-lg font-bold dark:text-white text-gray-900 tabular-nums">
              {avgDuration}s
            </p>
          </div>
          <div className="p-3 dark:bg-surface-hover/50 bg-gray-50">
            <span className="text-[10px] font-semibold uppercase text-gray-400">Device Vault</span>
            <p className="text-xs font-bold text-zinc-400 flex items-center gap-1 mt-1">
              <ShieldCheck size={14} /> Encrypted
            </p>
          </div>
        </div>
      </div>

      {testEmailStatus && (
        <div className="p-3 text-xs font-semibold bg-zinc-500/10 border border-zinc-500/20 text-zinc-500 flex items-center gap-2">
          <CheckCircle2 size={15} />
          <span>{testEmailStatus}</span>
        </div>
      )}

      {storageError && (
        <div
          role="alert"
          className="p-4 border border-amber-500/40 bg-amber-500/10 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-3"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <h4 className="text-sm font-bold">Automation history was not saved</h4>
              <p className="mt-0.5">{storageError.message}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleArchiveHistory}
                disabled={runs.length === 0}
                className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border border-amber-600/40 hover:bg-amber-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Download size={13} aria-hidden="true" />
                Archive history
              </button>
              {clearConfirmSource === 'banner' ? (
                <>
                  <span role="status" className="text-[11px] font-medium">
                    Clear saved runs for this automation?
                  </span>
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    disabled={runs.length === 0}
                    className="h-8 px-3 text-xs font-semibold bg-zinc-600 text-white hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Confirm clear history
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearConfirmSource(null)}
                    className="h-8 px-3 text-xs font-semibold border border-amber-600/40 hover:bg-amber-500/10 transition-colors"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setClearConfirmSource('banner')}
                  disabled={runs.length === 0}
                  className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border border-amber-600/40 hover:bg-amber-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Clear history
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStorageError(null)
                  if (clearConfirmSource === 'banner') setClearConfirmSource(null)
                }}
                className="h-8 px-3 text-xs font-semibold hover:bg-amber-500/10 transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs Header */}
      <div
        role="tablist"
        aria-label="Automation details sections"
        className="flex items-center gap-2 border-b dark:border-border border-gray-200"
      >
        <button
          type="button"
          role="tab"
          id="automation-tab-history"
          aria-selected={activeTab === 'history'}
          aria-controls="automation-panel-history"
          tabIndex={activeTab === 'history' ? 0 : -1}
          onKeyDown={(event) => handleTabKeyDown(event, 0)}
          onClick={() => selectTab('history')}
          className={`px-4 py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'history'
              ? 'border-zinc-900 text-zinc-900 dark:border-white dark:text-white'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
          }`}
        >
          <Clock size={14} aria-hidden="true" />
          <span>Execution History ({runs.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          id="automation-tab-config"
          aria-selected={activeTab === 'config'}
          aria-controls="automation-panel-config"
          tabIndex={activeTab === 'config' ? 0 : -1}
          onKeyDown={(event) => handleTabKeyDown(event, 1)}
          onClick={() => selectTab('config')}
          className={`px-4 py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'config'
              ? 'border-zinc-900 text-zinc-900 dark:border-white dark:text-white'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
          }`}
        >
          <FileText size={14} aria-hidden="true" />
          <span>Agent Configuration</span>
        </button>

        <button
          type="button"
          role="tab"
          id="automation-tab-emails"
          aria-selected={activeTab === 'emails'}
          aria-controls="automation-panel-emails"
          tabIndex={activeTab === 'emails' ? 0 : -1}
          onKeyDown={(event) => handleTabKeyDown(event, 2)}
          onClick={() => selectTab('emails')}
          className={`px-4 py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'emails'
              ? 'border-zinc-900 text-zinc-900 dark:border-white dark:text-white'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
          }`}
        >
          <Mail size={14} aria-hidden="true" />
          <span>Email & Delivery Logs</span>
        </button>
      </div>
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {selectionAnnouncement}
      </p>

      {/* Tab 1: Execution History Table */}
      {activeTab === 'history' && (
        <div
          role="tabpanel"
          id="automation-panel-history"
          aria-labelledby="automation-tab-history"
          tabIndex={0}
          className="space-y-4"
        >
          {runs.length > 0 && (
            <p id="history-summary" className="text-xs text-gray-500 dark:text-gray-400">
              <strong className="text-gray-900 dark:text-white tabular-nums">{history.ran}</strong>{' '}
              ran
              {' · '}
              <strong className="text-gray-900 dark:text-white tabular-nums">
                {history.skipped}
              </strong>{' '}
              skipped
              {' · '}
              <strong className="text-gray-900 dark:text-white tabular-nums">
                {history.missed}
              </strong>{' '}
              missed
              <span className="text-gray-400"> (missed: due while the app was not running)</span>
            </p>
          )}
          {runs.length > 0 && (
            <div className="p-4 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                    History retention
                  </h3>
                  <p className="text-xs text-gray-600 dark:text-gray-300">
                    This automation keeps its newest{' '}
                    {AUTOMATION_RUN_HISTORY_LIMITS.runsPerAutomation} runs, out of at most{' '}
                    {AUTOMATION_RUN_HISTORY_LIMITS.totalRuns} stored runs overall. Outputs and
                    errors longer than{' '}
                    {AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters.toLocaleString()} characters are
                    shortened when saved.
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Clearing removes this automation&apos;s saved run logs only; the automation and
                    its schedule stay configured. Archive a JSON copy first if you need an audit
                    record.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleArchiveHistory}
                    className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border border-zinc-500/30 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-500/10 transition-colors"
                  >
                    <Download size={13} aria-hidden="true" />
                    Archive history
                  </button>
                  {clearConfirmSource === 'history' ? (
                    <>
                      <span
                        role="status"
                        className="text-[11px] font-medium text-gray-600 dark:text-gray-300"
                      >
                        Clear this automation&apos;s runs?
                      </span>
                      <button
                        type="button"
                        onClick={handleClearHistory}
                        className="h-8 px-3 text-xs font-semibold bg-zinc-600 text-white hover:bg-zinc-700 transition-colors"
                      >
                        Confirm clear history
                      </button>
                      <button
                        type="button"
                        onClick={() => setClearConfirmSource(null)}
                        className="h-8 px-3 text-xs font-semibold border border-gray-200 dark:border-border text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-surface-hover transition-colors"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setClearConfirmSource('history')}
                      className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border border-zinc-500/30 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-500/10 transition-colors"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      Clear history
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          {historyStatus && (
            <p
              role="status"
              className="text-xs text-gray-600 dark:text-gray-300 border dark:border-border/60 border-gray-100 dark:bg-surface-card bg-white px-4 py-3"
            >
              {historyStatus}
            </p>
          )}
          {runs.length === 0 ? (
            <div className="text-center py-16 border dark:border-border border-gray-200 dark:bg-surface-card bg-white p-8">
              <Clock size={28} className="mx-auto mb-3 text-gray-400" />
              <h4 className="text-sm font-bold dark:text-white text-gray-900 mb-1">
                No recorded runs yet
              </h4>
              <p className="text-xs text-gray-500 mb-4">
                Trigger this automation manually or wait for the next scheduled cron tick.
              </p>
              <button
                onClick={handleRunNow}
                disabled={isRunning}
                className="h-8 px-3 text-xs font-bold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
              >
                Run Autopilot Now
              </button>
            </div>
          ) : (
            <div className=" border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white overflow-hidden ">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b dark:border-border/60 border-gray-100 dark:bg-surface-hover/40 bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Execution Time</th>
                      <th className="px-5 py-3">Duration</th>
                      <th className="px-5 py-3">Tokens</th>
                      <th className="px-5 py-3">Email Report</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-border/40 divide-gray-100">
                    {runs.map((run) => (
                      <tr
                        key={run.id}
                        onClick={() => setSelectedRun(run)}
                        className="hover:bg-gray-50 dark:hover:bg-surface-hover/50 cursor-pointer transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 font-semibold uppercase text-[10px] ${
                              run.status === 'success'
                                ? 'bg-zinc-500/15 text-zinc-500'
                                : run.status === 'running'
                                  ? 'bg-zinc-500/15 text-zinc-500'
                                  : isUnexecutedRun(run)
                                    ? 'border border-dashed border-zinc-500/50 text-zinc-500'
                                    : 'bg-zinc-500/15 text-zinc-500'
                            }`}
                          >
                            {run.status === 'success' && <CheckCircle2 size={11} />}
                            {run.status === 'running' && (
                              <Loader2 size={11} className="animate-spin" />
                            )}
                            {run.status === 'failed' && <AlertCircle size={11} />}
                            {run.status === 'missed' && <CalendarX size={11} />}
                            {run.status === 'skipped' && <SkipForward size={11} />}
                            <span>{run.status}</span>
                          </span>
                          {run.catchUp && (
                            <span
                              className="ml-1.5 text-[10px] font-semibold uppercase text-gray-500"
                              title="Run late, to catch up for a window that was missed"
                            >
                              catch-up
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 font-medium text-gray-700 dark:text-gray-300">
                          {formatDate(run.startedAt)}
                          {isUnexecutedRun(run) && (
                            <span className="block text-[11px] font-normal text-gray-500 dark:text-gray-400">
                              {describeUnexecutedRun(run).title}
                            </span>
                          )}
                          {run.catchUp && run.scheduledFor && (
                            <span className="block text-[11px] font-normal text-gray-500 dark:text-gray-400">
                              was due {formatDate(run.scheduledFor)}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-gray-600 dark:text-gray-400">
                          {isUnexecutedRun(run)
                            ? '—'
                            : `${((run.duration || 0) / 1000).toFixed(2)}s`}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-gray-600 dark:text-gray-400">
                          {run.tokens || '—'}
                        </td>
                        <td className="px-5 py-3.5 text-gray-500">
                          {run.emailSent ? (
                            <span className="text-zinc-500 flex items-center gap-1 font-medium">
                              <Mail size={12} /> Sent
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedRun(run)
                              }}
                              className="px-2.5 py-1 text-xs font-semibold bg-zinc-500/10 text-zinc-900 hover:bg-zinc-500/20 dark:text-white transition-colors"
                            >
                              {isUnexecutedRun(run) ? 'Details' : 'Inspect Output'}
                            </button>
                            <button
                              onClick={(e) => handleDeleteRun(run.id, e)}
                              className="p-1 text-gray-400 hover:text-zinc-500 transition-colors"
                              title="Delete Run"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Agent Configuration */}
      {activeTab === 'config' && (
        <div
          role="tabpanel"
          id="automation-panel-config"
          aria-labelledby="automation-tab-config"
          tabIndex={0}
          className="space-y-4"
        >
          <div className="p-6 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white space-y-6">
            <div>
              <h3 className="text-sm font-bold dark:text-white text-gray-900 uppercase tracking-wider mb-2">
                Configured Inputs Snapshot
              </h3>
              {automation.inputs && Object.keys(automation.inputs).length > 0 ? (
                <div className="space-y-3">
                  {Object.entries(automation.inputs).map(([k, v]) => (
                    <div
                      key={k}
                      className="p-3 dark:bg-surface-hover/50 bg-gray-50 border dark:border-border/40 border-gray-200"
                    >
                      <span className="text-[11px] font-bold text-gray-500 uppercase block mb-1">
                        {k}
                      </span>
                      <pre className="text-xs font-mono dark:text-gray-200 text-gray-800 whitespace-pre-wrap">
                        {Array.isArray(v) ? v.join(', ') : String(v)}
                      </pre>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400">No static inputs configured for this agent.</p>
              )}
            </div>

            <div>
              <h3 className="text-sm font-bold dark:text-white text-gray-900 uppercase tracking-wider mb-2">
                Missed Runs
              </h3>
              <p id="missed-policy" className="text-xs dark:text-gray-200 text-gray-800">
                <strong>{missedPolicy.label}.</strong> {missedPolicy.description}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                Scheduled runs only happen while this app is open. Use Edit to change what happens
                to runs that were due while it was closed.
              </p>
            </div>

            {automation.systemPrompt && (
              <div className="pt-4 border-t dark:border-border/60 border-gray-100">
                <h3 className="text-sm font-bold dark:text-white text-gray-900 uppercase tracking-wider mb-2">
                  System Prompt
                </h3>
                <div className="p-3.5 dark:bg-[#0A0A0A] bg-gray-900 text-zinc-400 font-mono text-xs whitespace-pre-wrap leading-relaxed">
                  {automation.systemPrompt}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Resend Email Activity */}
      {activeTab === 'emails' && (
        <div
          role="tabpanel"
          id="automation-panel-emails"
          aria-labelledby="automation-tab-emails"
          tabIndex={0}
          className="space-y-4"
        >
          <div className="p-6 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold dark:text-white text-gray-900">
                  Resend Email Notification Settings
                </h3>
                <p className="text-xs text-gray-500">
                  Current Recipient:{' '}
                  <strong>{automation.notificationEmail || 'Not configured'}</strong>
                </p>
              </div>

              <button
                onClick={handleSendTestEmail}
                disabled={testEmailSending || !automation.notificationEmail}
                className="px-3.5 py-2 text-xs font-semibold bg-zinc-500/10 text-zinc-500 hover:bg-zinc-500/20 border border-zinc-500/30 transition-colors flex items-center gap-1.5 disabled:opacity-40"
              >
                {testEmailSending ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Send size={13} />
                )}
                <span>Send Test Email</span>
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t dark:border-border/60 border-gray-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                Recent Dispatched Emails
              </h4>
              {emailLogs.length === 0 ? (
                <p className="text-xs text-gray-400 py-4">No email delivery logs recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {emailLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 dark:bg-surface-hover/50 bg-gray-50 border dark:border-border/40 border-gray-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold dark:text-gray-200 text-gray-800">
                          {log.subject}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          To: {log.to} • {formatDate(log.sentAt)}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-zinc-500/15 text-zinc-500">
                        {log.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Run Inspection Drawer */}
      <AutomationRunDrawer
        run={selectedRun}
        isOpen={Boolean(selectedRun)}
        onClose={() => setSelectedRun(null)}
      />

      {/* Edit Automation Modal */}
      <CreateAutomationModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        initialData={automation}
        onSuccess={reloadData}
      />
    </div>
  )
}
