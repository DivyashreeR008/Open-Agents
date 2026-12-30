import { useState, useEffect, useCallback, useRef } from 'react'
import { streamAgent } from './llmAdapter'
import { resolveAgentModel } from './resolveAgentModel'
import { recordAnalyticsRun } from './useAnalytics'
import { ACTIVITY_EVENT } from './agentActivity'
import { notifyRun } from './runNotifications'
import { hasIndexedDB, hydrateStore, loadRecordsSync, persistBatch } from './recordStore'

const API_KEY_PREFIX = 'oa_scheduler_key_'
const MAX_RESULTS = 50

const activeJobIds = new Set()

// ── Intervals in milliseconds
export const SCHEDULE_OPTIONS = [
  { value: 'hourly', label: 'Every hour', ms: 60 * 60 * 1000 },
  { value: 'daily', label: 'Every day', ms: 24 * 60 * 60 * 1000 },
  { value: 'weekly', label: 'Every week', ms: 7 * 24 * 60 * 60 * 1000 },
]

// ── Read / write helpers
function getStoredJobKey(jobId) {
  try {
    return sessionStorage.getItem(API_KEY_PREFIX + jobId) || ''
  } catch {
    return ''
  }
}

function setStoredJobKey(jobId, apiKey) {
  try {
    if (apiKey) sessionStorage.setItem(API_KEY_PREFIX + jobId, apiKey)
    else sessionStorage.removeItem(API_KEY_PREFIX + jobId)
  } catch {}
}

function removeStoredJobKey(jobId) {
  setStoredJobKey(jobId, '')
}

function stripJobSecret(job) {
  const { apiKey, ...safeJob } = job
  return safeJob
}

function normalizeJobs(records) {
  return records
    .map((entry) => entry?.value ?? entry)
    .filter(
      (job) => job && typeof job === 'object' && !Array.isArray(job) && typeof job.id === 'string'
    )
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
    .map((job) => ({
      ...job,
      apiKey: getStoredJobKey(job.id),
    }))
}

function loadJobs() {
  try {
    return normalizeJobs(
      loadRecordsSync('scheduled_jobs', {
        getId: (job, index) => job.id || `job_${index}`,
      })
    )
  } catch {
    return []
  }
}

function normalizeResults(records) {
  return records
    .map((entry) => entry?.value ?? entry)
    .filter(
      (res) => res && typeof res === 'object' && !Array.isArray(res) && typeof res.id === 'string'
    )
    .sort((a, b) => (Number(b.ranAt) || 0) - (Number(a.ranAt) || 0))
    .slice(0, MAX_RESULTS)
}

function loadResults() {
  try {
    return normalizeResults(
      loadRecordsSync('scheduler_results', {
        getId: (res, index) => res.id || `result_${index}`,
      })
    )
  } catch {
    return []
  }
}

/**
 * useScheduler — manages scheduled agent jobs stored in localStorage.
 *
 * A "job" object shape:
 * {
 *   id: string,
 *   agentId: string,
 *   agentName: string,
 *   agentDefinition: Object,   // full agent object snapshot
 *   inputs: Object,
 *   provider: string,
 *   model: string,
 *   apiKey: string,            // encrypted? no — same trust as sessionStorage
 *   schedule: 'hourly' | 'daily' | 'weekly',
 *   createdAt: number,
 *   lastRunAt: number | null,
 *   nextRunAt: number,
 *   enabled: boolean,
 *   label: string,             // user-facing name
 * }
 *
 * A "result" object shape:
 * {
 *   id: string,
 *   jobId: string,
 *   jobLabel: string,
 *   agentName: string,
 *   output: string,
 *   ranAt: number,
 *   duration: number,
 *   error: string | null,
 * }
 */
export function useScheduler({ autoRun = true } = {}) {
  const [jobs, setJobs] = useState(loadJobs)
  const [results, setResults] = useState(loadResults)
  const [running, setRunning] = useState({}) // jobId → boolean
  const jobsRef = useRef(jobs)
  const resultsRef = useRef(results)
  jobsRef.current = jobs
  resultsRef.current = results

  // ── Hydrate from IndexedDB on mount when available
  useEffect(() => {
    let active = true
    if (hasIndexedDB()) {
      hydrateStore('scheduled_jobs', { getId: (job, index) => job.id || `job_${index}` }).then(
        (records) => {
          if (!active) return
          setJobs(normalizeJobs(records))
        }
      )
      hydrateStore('scheduler_results', {
        getId: (res, index) => res.id || `result_${index}`,
      }).then((records) => {
        if (!active) return
        setResults(normalizeResults(records))
      })
    }
    return () => {
      active = false
    }
  }, [])

  // ── Add a new scheduled job
  const addJob = useCallback((jobData) => {
    const interval = SCHEDULE_OPTIONS.find((s) => s.value === jobData.schedule)
    const now = Date.now()
    const { apiKey, ...safeJobData } = jobData
    const job = {
      ...safeJobData,
      id: `job_${now}_${Math.random().toString(36).slice(2)}`,
      createdAt: now,
      lastRunAt: null,
      nextRunAt: now + (interval?.ms ?? 86_400_000),
      enabled: true,
      apiKey,
    }
    setStoredJobKey(job.id, apiKey)
    persistBatch('scheduled_jobs', { puts: [[job.id, stripJobSecret(job)]] })
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    setJobs((prev) => [job, ...prev])
    return job
  }, [])

  // ── Toggle enabled/disabled
  const toggleJob = useCallback((jobId) => {
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j
        const updated = { ...j, enabled: !j.enabled }
        persistBatch('scheduled_jobs', { puts: [[updated.id, stripJobSecret(updated)]] })
        window.dispatchEvent(new Event(ACTIVITY_EVENT))
        return updated
      })
    )
  }, [])

  // ── Delete a job
  const deleteJob = useCallback((jobId) => {
    removeStoredJobKey(jobId)
    persistBatch('scheduled_jobs', { deletes: [jobId] })
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    setJobs((prev) => prev.filter((j) => j.id !== jobId))
  }, [])

  // ── Delete a result
  const deleteResult = useCallback((resultId) => {
    persistBatch('scheduler_results', { deletes: [resultId] })
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    setResults((prev) => prev.filter((r) => r.id !== resultId))
  }, [])

  // ── Clear all results for a job
  const clearResultsForJob = useCallback((jobId) => {
    const idsToDelete = resultsRef.current.filter((r) => r.jobId === jobId).map((r) => r.id)
    if (idsToDelete.length > 0) {
      persistBatch('scheduler_results', { deletes: idsToDelete })
      window.dispatchEvent(new Event(ACTIVITY_EVENT))
    }
    setResults((prev) => prev.filter((r) => r.jobId !== jobId))
  }, [])

  // ── Manually run a job right now
  const runJob = useCallback(async (job, options = {}) => {
    if (activeJobIds.has(job.id)) return null
    activeJobIds.add(job.id)
    setRunning((prev) => ({ ...prev, [job.id]: true }))

    const startTime = Date.now()
    const runId = `result_${startTime}_${Math.random().toString(36).slice(2)}`
    let output = ''
    let errorMsg = null

    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error(
          'Skipped while offline — an internet connection is required to run scheduled jobs.'
        )
      }

      const agent = job.agentDefinition
      const actualProvider = agent.provider === 'any' ? job.provider : agent.provider
      const model = resolveAgentModel(agent, actualProvider, job.model)

      // Build user message from saved inputs
      const parts = []
      agent.inputs.forEach((input) => {
        const val = job.inputs[input.id]
        if (!val || (Array.isArray(val) && val.length === 0)) return
        parts.push(
          Array.isArray(val) ? `${input.label}: ${val.join(', ')}` : `${input.label}: ${val}`
        )
      })
      const userMessage = parts.join('\n\n')

      const result = await streamAgent({
        provider: actualProvider,
        model,
        apiKey: job.apiKey,
        systemPrompt: agent.systemPrompt,
        userMessage,
        onChunk: () => {},
      })

      output = result.content
      recordAnalyticsRun({
        runId,
        agentId: job.agentId,
        agentName: job.agentName,
        category: job.agentDefinition?.category || 'Scheduled',
        provider: actualProvider,
        model,
        duration: result.duration,
      })
      notifyRun(
        `Completed: ${job.label} — Agent run complete`,
        `${job.agentName} finished. Open OpenAgents to see the output.`
      )
    } catch (err) {
      errorMsg = err.message || 'Unknown error'
      notifyRun(`Failed: ${job.label} — Agent run failed`, `${job.agentName}: ${errorMsg}`)
    } finally {
      activeJobIds.delete(job.id)
      setRunning((prev) => ({ ...prev, [job.id]: false }))
    }

    const duration = Date.now() - startTime
    const interval = SCHEDULE_OPTIONS.find((s) => s.value === job.schedule)
    const now = Date.now()

    // Save result
    const newResult = {
      id: runId,
      agentId: job.agentId,
      trigger: options.trigger === 'scheduled' ? 'scheduled' : 'manual',
      jobId: job.id,
      jobLabel: job.label,
      agentName: job.agentName,
      output,
      ranAt: now,
      duration,
      error: errorMsg,
    }

    const evictedResultIds = resultsRef.current.slice(MAX_RESULTS - 1).map((r) => r.id)
    persistBatch('scheduler_results', {
      puts: [[newResult.id, newResult]],
      deletes: evictedResultIds,
    })
    setResults((prev) => [newResult, ...prev].slice(0, MAX_RESULTS))

    // Update job timestamps
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== job.id) return j
        const updated = {
          ...j,
          lastRunAt: now,
          nextRunAt: now + (interval?.ms ?? 86_400_000),
        }
        persistBatch('scheduled_jobs', { puts: [[updated.id, stripJobSecret(updated)]] })
        return updated
      })
    )
    window.dispatchEvent(new Event(ACTIVITY_EVENT))

    return newResult
  }, [])

  // ── On mount and every minute: check for due jobs and run them (if autoRun is true)
  useEffect(() => {
    if (!autoRun) return

    const checkDue = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      const currentJobs = hasIndexedDB() ? jobsRef.current : loadJobs()
      const now = Date.now()
      currentJobs.forEach((job) => {
        if (!job.enabled) return
        if (!job.apiKey) return
        if (activeJobIds.has(job.id)) return
        if (now >= job.nextRunAt) {
          runJob(job, { trigger: 'scheduled' })
        }
      })
    }

    // Check immediately on mount
    checkDue()

    // Then check every 60 seconds
    const interval = setInterval(checkDue, 60_000)
    return () => clearInterval(interval)
  }, [runJob, autoRun])

  return {
    jobs,
    results,
    running,
    addJob,
    toggleJob,
    deleteJob,
    deleteResult,
    clearResultsForJob,
    runJob,
  }
}
