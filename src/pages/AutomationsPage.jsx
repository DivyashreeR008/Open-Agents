import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Clock,
  Play,
  Trash2,
  ToggleLeft,
  ToggleRight,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Zap,
  Loader2,
  Plus,
  ShieldCheck,
  Mail,
  Search,
  Filter,
  Activity,
  ArrowUpRight,
  Lock,
  Sparkles,
  RefreshCw,
  CalendarX,
  X,
  Download,
} from 'lucide-react'
import {
  loadAutomations,
  loadRuns,
  toggleAutomation,
  deleteAutomation,
  runAutomationNow,
  initAutomationEngine,
  clearAllAutomationRuns,
  downloadRunsArchive,
} from '../lib/automationsService'
import {
  AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE,
  AUTOMATION_RUN_HISTORY_LIMITS,
  AUTOMATION_STORAGE_ERROR_EVENT,
} from '../lib/automationHistoryRetention'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useOnlineStatus } from '../lib/useOnlineStatus'
import CreateAutomationModal from '../components/CreateAutomationModal'
import { isUnexecutedRun, summarizeHistory } from '../lib/missedRuns'

const MISSED_BANNER_KEY = 'oa_missed_runs_banner_dismissed_at'
const MISSED_BANNER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

function readDismissedAt() {
  try {
    return Number(localStorage.getItem(MISSED_BANNER_KEY)) || 0
  } catch {
    return 0
  }
}

function ClearHistoryControls({ confirmed, disabled, onAsk, onConfirm, onCancel }) {
  if (!confirmed) {
    return (
      <button
        type="button"
        onClick={onAsk}
        disabled={disabled}
        className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border border-zinc-500/30 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        <Trash2 size={13} aria-hidden="true" />
        Clear history
      </button>
    )
  }
  return (
    <>
      <span role="status" className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
        Clear all saved run logs?
      </span>
      <button
        type="button"
        onClick={onConfirm}
        disabled={disabled}
        className="h-8 px-3 text-xs font-semibold bg-zinc-600 text-white hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        Confirm clear history
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="h-8 px-3 text-xs font-semibold border border-gray-200 dark:border-border text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-surface-hover transition-colors"
      >
        Cancel
      </button>
    </>
  )
}

export default function AutomationsPage() {
  useDocumentTitle('Scheduled Automations')
  const navigate = useNavigate()
  const { isOffline } = useOnlineStatus()

  const [automations, setAutomations] = useState([])
  const [runs, setRuns] = useState([])
  const [runningMap, setRunningMap] = useState({})
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all') // all | active | paused
  const [scheduleFilter, setScheduleFilter] = useState('all') // all | hourly | daily | weekly
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingAutomation, setEditingAutomation] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [missedDismissedAt, setMissedDismissedAt] = useState(readDismissedAt)
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('')
  const [notificationBanner, setNotificationBanner] = useState(
    'Notification' in window ? Notification.permission : 'unsupported'
  )
  const [storageError, setStorageError] = useState(null)
  const [archiveStatus, setArchiveStatus] = useState('')
  const [clearConfirmSource, setClearConfirmSource] = useState(null)

  const reloadData = () => {
    setAutomations(loadAutomations())
    setRuns(loadRuns())
  }

  useEffect(() => {
    reloadData()
    initAutomationEngine()
    const interval = setInterval(reloadData, 5000)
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
  }, [])

  const handleArchiveHistory = () => {
    const result = downloadRunsArchive()
    if (result?.ok) {
      setArchiveStatus(
        `Archived ${result.count} ${result.count === 1 ? 'run' : 'runs'} to ${result.filename}.`
      )
    } else {
      setArchiveStatus(result?.message || 'Automation history could not be archived.')
    }
  }

  const handleClearHistory = () => {
    const result = clearAllAutomationRuns()
    setClearConfirmSource(null)
    if (result?.ok) {
      setStorageError(null)
      setArchiveStatus(
        `Cleared ${result.removed} saved ${result.removed === 1 ? 'run' : 'runs'}. Automations remain configured.`
      )
      reloadData()
    } else {
      setArchiveStatus('')
      setStorageError({
        reason: result?.reason || 'storage',
        message: result?.message || AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE,
      })
      reloadData()
    }
  }

  const handleToggle = async (id) => {
    const target = automations.find((item) => item.id === id)
    await toggleAutomation(id)
    reloadData()
    if (target) {
      setSelectionAnnouncement(`${target.name} ${target.enabled ? 'paused' : 'resumed'}.`)
    }
  }

  const handleDelete = async (id) => {
    await deleteAutomation(id)
    setConfirmDeleteId(null)
    reloadData()
  }

  const handleRunNow = async (id) => {
    setRunningMap((prev) => ({ ...prev, [id]: true }))
    try {
      await runAutomationNow(id)
    } catch (err) {
      alert(err.message || 'Run failed')
    } finally {
      setRunningMap((prev) => ({ ...prev, [id]: false }))
      reloadData()
    }
  }

  const requestNotificationPermission = async () => {
    if ('Notification' in window) {
      const perm = await Notification.requestPermission()
      setNotificationBanner(perm)
    }
  }

  // KPIs
  const totalCount = automations.length
  const activeCount = automations.filter((a) => a.enabled).length
  // Missed and skipped windows did not run, so they are not counted as runs here.
  const totalRunsCount = runs.filter((r) => !isUnexecutedRun(r)).length
  const successfulRuns = runs.filter((r) => r.status === 'success').length
  const successRate =
    totalRunsCount > 0 ? Math.round((successfulRuns / totalRunsCount) * 100) : null

  // Runs that did not happen since the banner was last dismissed (looking back at most a week)
  const bannerSince = Math.max(missedDismissedAt, Date.now() - MISSED_BANNER_WINDOW_MS)
  const recentUnexecuted = runs.filter(
    (r) => isUnexecutedRun(r) && (r.detectedAt || r.startedAt) > bannerSince
  )
  const recentSummary = summarizeHistory(recentUnexecuted)
  const recentAutomationCount = new Set(recentUnexecuted.map((r) => r.automationId)).size

  const dismissMissedBanner = () => {
    const now = Date.now()
    try {
      localStorage.setItem(MISSED_BANNER_KEY, String(now))
    } catch {}
    setMissedDismissedAt(now)
  }

  // Filtered list
  const filtered = automations.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.agentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.category && item.category.toLowerCase().includes(searchQuery.toLowerCase()))

    const matchesStatus =
      statusFilter === 'all' ? true : statusFilter === 'active' ? item.enabled : !item.enabled

    const matchesSchedule = scheduleFilter === 'all' ? true : item.schedule === scheduleFilter

    return matchesSearch && matchesStatus && matchesSchedule
  })

  const formatCountdown = (nextRunAt) => {
    if (!nextRunAt) return '—'
    const diff = nextRunAt - Date.now()
    if (diff <= 0) return 'Due now'
    const mins = Math.floor(diff / 60000)
    const hrs = Math.floor(mins / 60)
    const days = Math.floor(hrs / 24)
    if (days > 0) return `in ${days}d ${hrs % 24}h`
    if (hrs > 0) return `in ${hrs}h ${mins % 60}m`
    return `in ${mins}m`
  }

  const formatDate = (ts) => {
    if (!ts) return 'Never'
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in pb-16">
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {selectionAnnouncement}
      </p>
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="w-9 h-9 bg-zinc-500/15 flex items-center justify-center text-zinc-600 dark:text-zinc-300">
              <Clock size={20} className="animate-spin-slow" />
            </div>
            <h1 className="font-display text-[26px] font-semibold tracking-[-0.025em] text-zinc-900 dark:text-text-primary">
              Scheduled Automations
            </h1>
            <span className="text-[11px] font-bold px-2.5 py-0.5 bg-zinc-500/20 text-zinc-700 border border-zinc-500/30 dark:text-zinc-300">
              Autopilot
            </span>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-text-secondary">
            Set your favorite AI agents on autopilot with recurring schedules, execution history,
            and Resend email alerts.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {notificationBanner === 'default' && (
            <button
              onClick={requestNotificationPermission}
              className="px-3.5 py-2 text-xs font-semibold text-zinc-900 border border-zinc-500/30 hover:bg-zinc-500/10 dark:text-white dark:border-white/30 transition-colors flex items-center gap-1.5"
            >
              <Zap size={14} />
              Enable Alerts
            </button>
          )}

          <button
            onClick={() => {
              setEditingAutomation(null)
              setIsCreateModalOpen(true)
            }}
            className="h-8 px-3 text-xs font-bold text-white bg-zinc-500 hover:bg-zinc-400 shadow-panel transition-colors flex items-center gap-2"
          >
            <Plus size={16} />
            Schedule New Agent
          </button>
        </div>
      </div>

      {/* Security & Architecture Highlight Banner */}
      <div className="p-4 sm:p-5 border dark:border-zinc-500/25 border-zinc-200 bg-zinc-500/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 bg-zinc-500/20 flex items-center justify-center text-zinc-500 shrink-0">
            <ShieldCheck size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100">
                Device-bound Encrypted Key Storage
              </h4>
              <span className="text-[10px] font-semibold px-2 py-0.2 bg-zinc-500/20 text-zinc-500">
                Active Protection
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Automation keys use AES-GCM with a non-extractable key held by this browser profile.
              Ciphertext stays on this device; re-entry is required on another device or after site
              data is cleared.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 text-xs font-mono text-gray-500 dark:text-gray-400">
          <div className="flex items-center gap-1.5 px-3 py-1.5 dark:bg-surface-card bg-white border dark:border-border border-gray-200">
            <Lock size={12} className="text-zinc-400" />
            <span>Device AES-GCM</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 dark:bg-surface-card bg-white border dark:border-border border-gray-200">
            <Mail size={12} className="text-zinc-400" />
            <span>Resend Alerts</span>
          </div>
        </div>
      </div>

      {isOffline && (
        <div
          role="status"
          className="p-4 border border-amber-500/40 bg-amber-500/10 text-xs text-amber-950 dark:text-amber-100"
        >
          You are offline — scheduled automations pause while offline and only execute while this
          app is open and connected to the internet.
        </div>
      )}

      {storageError && (
        <div
          role="alert"
          className="p-4 border border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100 flex items-start gap-3"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <h4 className="text-sm font-bold">Automation history was not saved</h4>
              <p className="text-xs mt-0.5">{storageError.message}</p>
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
              <ClearHistoryControls
                confirmed={clearConfirmSource === 'banner'}
                disabled={runs.length === 0}
                onAsk={() => setClearConfirmSource('banner')}
                onConfirm={handleClearHistory}
                onCancel={() => setClearConfirmSource(null)}
              />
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

      {recentUnexecuted.length > 0 && (
        <div
          id="missed-runs-banner"
          role="status"
          className="p-4 border border-dashed dark:border-zinc-500/40 border-zinc-300 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <CalendarX size={18} className="text-zinc-500 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100">
                {recentSummary.missed > 0
                  ? `${recentSummary.missed} scheduled ${recentSummary.missed === 1 ? 'run was' : 'runs were'} missed`
                  : `${recentSummary.skipped} scheduled ${recentSummary.skipped === 1 ? 'run was' : 'runs were'} skipped`}
                {recentSummary.missed > 0 &&
                  recentSummary.skipped > 0 &&
                  `, and ${recentSummary.skipped} skipped`}
                {` across ${recentAutomationCount} ${recentAutomationCount === 1 ? 'automation' : 'automations'}`}
              </h4>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Scheduled runs only happen while this app is open. Open an automation to see what
                was missed, or use Edit to change what happens to runs that were due while it was
                closed.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissMissedBanner}
            aria-label="Dismiss missed runs notice"
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 sm:p-5 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white hover:border-zinc-400 dark:hover:border-zinc-400 transition-colors">
          <div className="flex items-center justify-between text-gray-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Total Automations</span>
            <Calendar size={16} className="text-zinc-900 dark:text-white" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white tabular-nums">
            {totalCount}
          </div>
          <p className="text-[11px] text-gray-400 mt-1">Configured agents</p>
        </div>

        <div className="p-4 sm:p-5 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white hover:border-zinc-500/30 transition-colors">
          <div className="flex items-center justify-between text-gray-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Active Autopilots</span>
            <Activity size={16} className="text-zinc-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-zinc-500 tabular-nums">
            {activeCount}
          </div>
          <p className="text-[11px] text-gray-400 mt-1">Running on schedule</p>
        </div>

        <div className="p-4 sm:p-5 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white hover:border-zinc-500/30 transition-colors">
          <div className="flex items-center justify-between text-gray-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Recorded Runs</span>
            <Zap size={16} className="text-zinc-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white tabular-nums">
            {totalRunsCount}
          </div>
          <p className="text-[11px] text-gray-400 mt-1">Captured in run history</p>
        </div>

        <div className="p-4 sm:p-5 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white hover:border-zinc-500/30 transition-colors">
          <div className="flex items-center justify-between text-gray-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Success Rate</span>
            <CheckCircle2 size={16} className="text-zinc-500" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-zinc-500 tabular-nums">
            {successRate === null ? 'No runs' : `${successRate}%`}
          </div>
          <p className="text-[11px] text-gray-400 mt-1">
            {successRate === null
              ? 'No executed runs recorded yet'
              : `All executed runs · ${successfulRuns} of ${totalRunsCount} succeeded`}
          </p>
        </div>
      </div>

      {/* Run history retention and cleanup */}
      <div className="p-4 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white space-y-3">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
              Automation history retention
            </h2>
            <p className="text-xs text-gray-600 dark:text-gray-300">
              Run history keeps the newest {AUTOMATION_RUN_HISTORY_LIMITS.runsPerAutomation} runs
              per automation and up to {AUTOMATION_RUN_HISTORY_LIMITS.totalRuns} runs overall.
              Outputs and errors longer than{' '}
              {AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters.toLocaleString()} characters are
              shortened when saved.
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Clearing history removes saved run logs; automations and schedules stay configured.
              Archive a JSON copy first if you need an audit record. Individual runs can still be
              deleted from an automation&apos;s history.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveHistory}
              disabled={runs.length === 0}
              className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border border-zinc-500/30 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Download size={13} aria-hidden="true" />
              Archive history
            </button>
            <ClearHistoryControls
              confirmed={clearConfirmSource === 'panel'}
              disabled={runs.length === 0}
              onAsk={() => setClearConfirmSource('panel')}
              onConfirm={handleClearHistory}
              onCancel={() => setClearConfirmSource(null)}
            />
          </div>
        </div>
        {archiveStatus && (
          <p
            role="status"
            className="text-xs text-gray-600 dark:text-gray-300 border-t dark:border-border/60 border-gray-100 pt-2"
          >
            {archiveStatus}
          </p>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3 sm:p-4 border dark:border-border/80 border-gray-200 dark:bg-surface-card bg-white flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            aria-label="Search automations or agents"
            type="text"
            placeholder="Search automations or agents..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 pl-9 pr-4 text-xs dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none focus:ring-1 focus:ring-zinc-500/40"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
          {/* Status Filter */}
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="paused">Paused Only</option>
          </select>

          {/* Schedule Interval Filter */}
          <select
            aria-label="Filter by schedule"
            value={scheduleFilter}
            onChange={(e) => setScheduleFilter(e.target.value)}
            className="h-9 px-3 text-xs dark:bg-surface-input dark:border-border bg-gray-50 border border-gray-200 outline-none"
          >
            <option value="all">All Schedules</option>
            <option value="hourly">Hourly</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>

          <button
            onClick={reloadData}
            title="Refresh list"
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-surface-hover transition-colors"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 && (
        <div className="text-center py-20 border dark:border-border border-gray-200 bg-white dark:bg-surface-card p-8">
          <div className="w-16 h-16 bg-zinc-500/10 flex items-center justify-center mx-auto mb-4 text-zinc-600 dark:text-zinc-300">
            <Clock size={28} />
          </div>
          <h3 className="text-base font-bold dark:text-white text-gray-900 mb-1">
            No automations found
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto mb-6">
            {searchQuery || statusFilter !== 'all' || scheduleFilter !== 'all'
              ? 'Try adjusting your search query or filters to find what you are looking for.'
              : 'Put your favorite agents on recurring autopilot with automated runs and email reports.'}
          </p>
          <button
            onClick={() => {
              setEditingAutomation(null)
              setIsCreateModalOpen(true)
            }}
            className="px-5 py-2.5 text-xs font-bold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 transition-colors"
          >
            Schedule Your First Agent
          </button>
        </div>
      )}

      {/* Automations Cards Grid */}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((auto) => {
            const isRunning = runningMap[auto.id]
            const autoRuns = runs.filter((r) => r.automationId === auto.id)
            const lastRun = autoRuns[0]

            return (
              <div
                key={auto.id}
                className={`min-w-0 border p-5 transition-all duration-200 relative group flex flex-col justify-between
                  dark:bg-surface-card dark:border-border/80 bg-white border-gray-200 
                  ${!auto.enabled ? 'opacity-75 bg-gray-50/50 dark:bg-surface/50' : ''}`}
              >
                <div>
                  {/* Top Bar: Status Toggle & Badges */}
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 uppercase ${
                          auto.enabled
                            ? 'bg-zinc-500/15 text-zinc-500'
                            : 'bg-gray-200 dark:bg-gray-800 text-gray-500'
                        }`}
                      >
                        {auto.enabled ? 'Active' : 'Paused'}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 bg-zinc-500/10 text-zinc-900 dark:text-white">
                        {auto.schedule} ({auto.cron})
                      </span>
                      {auto.emailNotification && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 bg-zinc-500/10 text-zinc-500 flex items-center gap-1">
                          <Mail size={10} /> Email
                        </span>
                      )}
                      {summarizeHistory(autoRuns).missed > 0 && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 border border-dashed border-zinc-500/50 text-zinc-500 flex items-center gap-1">
                          <CalendarX size={10} /> {summarizeHistory(autoRuns).missed} missed
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggle(auto.id)}
                      aria-label={auto.enabled ? 'Pause Autopilot' : 'Resume Autopilot'}
                      aria-pressed={Boolean(auto.enabled)}
                      className={`transition-colors ${auto.enabled ? 'text-zinc-900 dark:text-white' : 'text-gray-300 dark:text-gray-600'}`}
                      title={auto.enabled ? 'Pause Autopilot' : 'Resume Autopilot'}
                    >
                      {auto.enabled ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
                    </button>
                  </div>

                  {/* Title & Agent Info */}
                  <Link
                    to={`/automations/${auto.id}`}
                    className="block group-hover:text-black dark:group-hover:text-white transition-colors"
                  >
                    <h3 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary line-clamp-1">
                      {auto.name}
                    </h3>
                  </Link>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-gray-500 dark:text-gray-400">
                    <span className="min-w-0 [overflow-wrap:anywhere] font-medium text-gray-700 dark:text-gray-300">
                      {auto.agentName}
                    </span>
                    <span aria-hidden="true">•</span>
                    <span className="min-w-0 [overflow-wrap:anywhere] font-mono text-[11px]">
                      {auto.provider} ({auto.model})
                    </span>
                  </div>

                  {/* Timestamps */}
                  <div className="grid grid-cols-2 gap-2 mt-4 p-3 dark:bg-surface-hover/60 bg-gray-50 text-xs">
                    <div>
                      <span className="text-[10px] font-medium text-gray-400 block">Last Run</span>
                      <span className="font-medium dark:text-gray-200 text-gray-700">
                        {formatDate(auto.lastRunAt)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-medium text-gray-400 block">
                        Next Autopilot Trigger
                      </span>
                      <span className="font-medium text-zinc-900 dark:text-white">
                        {auto.enabled ? formatCountdown(auto.nextRunAt) : 'Paused'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom Actions Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 mt-5 pt-4 border-t dark:border-border/60 border-gray-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleRunNow(auto.id)}
                      disabled={isRunning}
                      className="px-3 py-1.5 text-xs font-semibold text-zinc-900 bg-zinc-500/10 hover:bg-zinc-500/20 border border-zinc-500/20 dark:text-white transition-colors flex items-center gap-1.5 disabled:opacity-50"
                      title="Execute Autopilot Run Now"
                    >
                      {isRunning ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Play size={13} />
                      )}
                      <span>{isRunning ? 'Running...' : 'Run Now'}</span>
                    </button>

                    <Link
                      to={`/automations/${auto.id}`}
                      className="px-3 py-1.5 text-xs font-semibold dark:hover:bg-surface-hover hover:bg-gray-100 text-gray-600 dark:text-gray-300 transition-colors flex items-center gap-1"
                    >
                      <span>Logs ({autoRuns.length})</span>
                      <ChevronRight size={13} />
                    </Link>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingAutomation(auto)
                        setIsCreateModalOpen(true)
                      }}
                      className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-surface-hover transition-colors text-xs font-medium"
                      title="Edit Automation"
                    >
                      Edit
                    </button>

                    {confirmDeleteId === auto.id ? (
                      <button
                        onClick={() => handleDelete(auto.id)}
                        className="px-2 py-1 text-xs font-semibold bg-zinc-500 text-white hover:bg-zinc-600 transition-colors"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(auto.id)}
                        className="p-1.5 text-gray-400 hover:text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-500/10 transition-colors"
                        title="Delete Automation"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal for Creating or Editing */}
      <CreateAutomationModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false)
          setEditingAutomation(null)
        }}
        initialData={editingAutomation}
        onSuccess={reloadData}
      />
    </div>
  )
}
