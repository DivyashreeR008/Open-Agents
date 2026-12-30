import { useState, useCallback, useEffect } from 'react'
import { stripCredentialFields } from './secretPolicy'
import { ACTIVITY_EVENT } from './agentActivity'
import { runUsesPrompt } from './promptCopies'
import {
  clearPersistedStore,
  getRecordPrefix,
  hasIndexedDB,
  hydrateStore,
  isQuotaError,
  loadRecordsSync,
  persistBatch,
} from './recordStore'

const STORAGE_KEY = 'OpenAgents_history'
const RECORD_PREFIX = getRecordPrefix('history')

export const HISTORY_LIMITS = Object.freeze({
  items: 10,
  outputCharacters: 20000,
  totalCharacters: 200000,
})

const OUTPUT_TRUNCATION_SUFFIX =
  '\n\n[Output truncated in history to keep it within the local storage limit.]'

function serializedLength(history) {
  return JSON.stringify(history).length
}

function trimRun(run) {
  if (typeof run.output !== 'string' || run.output.length <= HISTORY_LIMITS.outputCharacters) {
    return run
  }
  return {
    ...run,
    output: `${run.output.slice(0, HISTORY_LIMITS.outputCharacters)}${OUTPUT_TRUNCATION_SUFFIX}`,
  }
}

function boundHistory(history) {
  const bounded = history.slice(0, HISTORY_LIMITS.items).map(trimRun)
  // Keep at least the newest run even if its inputs are unusually large. The
  // output cap above is the normal way a single entry stays small.
  while (bounded.length > 1 && serializedLength(bounded) > HISTORY_LIMITS.totalCharacters) {
    bounded.pop()
  }
  return bounded
}

function normalizeRecords(records) {
  const valid = records
    .map((entry) => entry?.value ?? entry)
    .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
    .reverse()
    .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
  return boundHistory(valid)
}

function loadHistory() {
  try {
    let legacyCorrupt = false
    const records = loadRecordsSync('history', {
      getId: (entry, index) => entry.id || `legacy_${index}`,
      onLegacyParseError: () => {
        legacyCorrupt = true
      },
    })
    if (legacyCorrupt) return []
    return normalizeRecords(records)
  } catch (error) {
    console.error('Error loading history:', error)
    return []
  }
}

const usesAny = (run, texts) => texts.some((text) => runUsesPrompt(run, text))

export function countRunsUsing(texts) {
  return loadHistory().filter((run) => usesAny(run, texts)).length
}

export function deleteRunsUsing(texts) {
  const existing = loadHistory()
  const deleteIds = existing.filter((run) => usesAny(run, texts)).map((run) => run.id)
  if (deleteIds.length === 0) {
    return { ok: true, history: existing }
  }
  const result = persistBatch('history', { deletes: deleteIds })
  if (result.ok) {
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    return { ok: true, history: existing.filter((run) => !usesAny(run, texts)) }
  }
  return { ok: false, error: result.error }
}
/**
 * Custom hook to manage agent execution history with per-record persistence
 * (IndexedDB when available, per-record localStorage fallback otherwise).
 *
 * Footprint: at most 10 runs, 20,000 output characters per run (plus a short
 * truncation marker), with older runs removed to stay near a 200,000
 * serialized-character budget. Long outputs are truncated in history and the
 * recent-run panel says so.
 *
 * Each save, delete, or clear only writes or removes the affected record(s)
 * inside a transactional unit rather than re-serializing the entire dataset.
 * A run is added to React state only after the storage write succeeds.
 */
export const useHistory = () => {
  const [history, setHistory] = useState(() => loadHistory())

  // Hydrate from IndexedDB on mount when available, and pick up cross-tab
  // localStorage writes in fallback mode.
  useEffect(() => {
    let active = true
    if (hasIndexedDB()) {
      hydrateStore('history', {
        getId: (entry, index) => entry.id || `legacy_${index}`,
      }).then((records) => {
        if (!active) return
        setHistory(normalizeRecords(records))
      })
    }

    const handleStorage = (e) => {
      if (e.key === STORAGE_KEY || e.key === null || (e.key && e.key.startsWith(RECORD_PREFIX))) {
        setHistory(loadHistory())
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => {
      active = false
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  /**
   * Save a new run to history.
   * @param {Object} run - The run data (agentId, agentName, inputs, output, provider).
   *   Pass runId to reuse the same id in analytics so the run is not counted twice.
   * @returns {{ok: boolean, pruned?: boolean, error?: Error, reason?: 'quota'|'storage'}}
   */
  const saveRun = useCallback(
    ({ runId, ...run }) => {
      const timestamp = Date.now()
      const newRun = {
        ...stripCredentialFields(run),
        id: runId || `${run.agentId}_${timestamp}`,
        timestamp,
      }

      const existing = hasIndexedDB() ? history : loadHistory()
      const dedupedExisting = existing.filter((entry) => entry.id !== newRun.id)
      const candidate = boundHistory([newRun, ...dedupedExisting])
      const budgetPruned =
        candidate.length < Math.min(dedupedExisting.length + 1, HISTORY_LIMITS.items)

      const keptIds = new Set(candidate.map((entry) => entry.id))
      const evictedIds = dedupedExisting
        .filter((entry) => !keptIds.has(entry.id))
        .map((entry) => entry.id)
      const storedNewRun = candidate.find((entry) => entry.id === newRun.id) || trimRun(newRun)

      let result = persistBatch('history', {
        puts: [[storedNewRun.id, storedNewRun]],
        deletes: evictedIds,
      })

      if (!result.ok && isQuotaError(result.error)) {
        // Storage is tight. Keep the newest run rather than rejecting it just
        // because older entries no longer fit.
        const fallback = boundHistory([newRun])
        const fallbackRun = fallback[0]
        clearPersistedStore('history')
        const fallbackResult = persistBatch('history', {
          puts: [[fallbackRun.id, fallbackRun]],
        })
        if (fallbackResult.ok) {
          window.dispatchEvent(new Event(ACTIVITY_EVENT))
          setHistory(fallback)
          return { ok: true, pruned: fallback.length < candidate.length }
        }
        result = fallbackResult
      }

      if (result.ok) {
        window.dispatchEvent(new Event(ACTIVITY_EVENT))
        setHistory(candidate)
        return { ok: true, pruned: budgetPruned }
      }

      if (isQuotaError(result.error)) {
        console.error('LocalStorage quota exceeded. History was not saved.')
      } else {
        console.error('Error saving history to localStorage:', result.error)
      }

      return {
        ok: false,
        error: result.error,
        reason: isQuotaError(result.error) ? 'quota' : 'storage',
      }
    },
    [history]
  )

  /**
   * Delete a specific run from history.
   * @param {string} runId - The unique ID of the run to delete.
   * @returns {{ok: boolean, error?: Error}}
   */
  const deleteRun = useCallback((runId) => {
    const result = persistBatch('history', { deletes: [runId] })
    if (result.ok) {
      window.dispatchEvent(new Event(ACTIVITY_EVENT))
      setHistory((prev) => prev.filter((run) => run.id !== runId))
    }
    return result
  }, [])

  /**
   * Clear all history from state and storage.
   * @returns {{ok: boolean, error?: Error}}
   */
  const clearHistory = useCallback(() => {
    const result = clearPersistedStore('history')
    if (result.ok) {
      window.dispatchEvent(new Event(ACTIVITY_EVENT))
      setHistory([])
    }
    return result
  }, [])

  /**
   * Get the current history (optional wrapper, history state is already returned).
   */
  const getHistory = useCallback(() => history, [history])

  return {
    history,
    saveRun,
    deleteRun,
    clearHistory,
    getHistory,
  }
}

export default useHistory
