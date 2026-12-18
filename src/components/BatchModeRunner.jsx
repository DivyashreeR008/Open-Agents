import { useState, useRef, useMemo, useEffect } from 'react'
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  Upload,
  Download,
  StopCircle,
  Zap,
  FileText,
  Trash2,
} from 'lucide-react'
import CustomSelect from './CustomSelect'
import { runBatch, parsePastedLines, parseCSV } from '../lib/batchRunner'
import { exportBatchAsCSV, exportBatchAsMarkdown } from '../lib/exportBatch'
import { loadBatchState, saveBatchState, clearBatchState } from '../lib/batchPersistence'

const MAX_BATCH_SIZE = 25

const STATUS_COLORS = {
  waiting: 'dark:text-text-muted text-gray-400',
  running: 'text-zinc-900 dark:text-white',
  done: 'text-zinc-400',
  failed: 'text-zinc-400',
  cancelled: 'text-amber-600 dark:text-amber-300',
}

function StatusIcon({ status }) {
  if (status === 'waiting') return <Clock size={13} className={STATUS_COLORS.waiting} />
  if (status === 'running')
    return <Loader2 size={13} className="text-zinc-900 dark:text-white animate-spin" />
  if (status === 'done') return <CheckCircle2 size={13} className={STATUS_COLORS.done} />
  if (status === 'failed') return <XCircle size={13} className={STATUS_COLORS.failed} />
  if (status === 'cancelled') return <StopCircle size={13} className={STATUS_COLORS.cancelled} />
  return null
}

// Field types that can sensibly hold one "row" of batch data
const BATCHABLE_TYPES = ['text', 'textarea', 'code']

export default function BatchModeRunner({ agent, provider, apiKey, selectedModel, systemPrompt }) {
  const batchableFields = useMemo(
    () => agent.inputs.filter((i) => BATCHABLE_TYPES.includes(i.type)),
    [agent]
  )

  const [storedBatch] = useState(() => loadBatchState(agent.id))
  const defaultBatchFieldId = batchableFields[0]?.id || ''
  const restoredBatchFieldId =
    storedBatch?.batchFieldId &&
    batchableFields.some((field) => field.id === storedBatch.batchFieldId)
      ? storedBatch.batchFieldId
      : defaultBatchFieldId

  const [batchFieldId, setBatchFieldId] = useState(restoredBatchFieldId)
  const [fixedInputs, setFixedInputs] = useState(() => storedBatch?.fixedInputs || {})
  const [rawPaste, setRawPaste] = useState(() => storedBatch?.rawPaste || '')
  const [items, setItems] = useState(() => storedBatch?.items || []) // string[]
  const [csvRawRows, setCsvRawRows] = useState(null) // string[][] from parseCSV, before header decision
  const [csvHasHeader, setCsvHasHeader] = useState(false)
  const [csvColumnIndex, setCsvColumnIndex] = useState(0)
  const [results, setResults] = useState(() =>
    (storedBatch?.results || []).map((row) =>
      // A request cannot still be in flight after a reload; make it retryable.
      row.status === 'running' ? { ...row, status: 'cancelled' } : row
    )
  ) // [{input, status, output, error}]
  const [running, setRunning] = useState(false)
  const [persistenceError, setPersistenceError] = useState('')
  const [hasRun, setHasRun] = useState(() => (storedBatch?.results?.length || 0) > 0)
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('')
  const fileInputRef = useRef(null)
  const abortControllerRef = useRef(null)
  const mountedRef = useRef(true)
  const runTokenRef = useRef(0)
  const stateRef = useRef(null)

  stateRef.current = { batchFieldId, rawPaste, fixedInputs, items, results }

  useEffect(() => {
    const saved = saveBatchState(agent.id, { batchFieldId, rawPaste, fixedInputs, items, results })
    setPersistenceError(
      saved.ok
        ? ''
        : 'Batch progress could not be saved in this browser. Free up storage space or clear an older saved batch before leaving this page.'
    )
  }, [agent.id, batchFieldId, rawPaste, fixedInputs, items, results])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      runTokenRef.current += 1
      const controller = abortControllerRef.current
      if (controller) {
        abortControllerRef.current = null
        controller.abort()
        const latest = stateRef.current
        if (latest) {
          const cancelledResults = latest.results.map((row) =>
            row.status === 'running' ? { ...row, status: 'cancelled' } : row
          )
          saveBatchState(agent.id, { ...latest, results: cancelledResults })
        }
      }
    }
  }, [agent.id])

  useEffect(() => {
    if (!running) return undefined
    const handleBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [running])

  const otherFields = agent.inputs.filter((i) => i.id !== batchFieldId)

  const updateFixedInput = (id, value) => {
    setFixedInputs((prev) => ({ ...prev, [id]: value }))
  }

  // Resolve a fixed field's effective value: explicit user input, else the
  // field's defaultValue, else a sensible empty value. This matters because
  // shared fields show their defaultValue in the UI even before the user
  // touches them — canRun() and the run payload must agree with what's shown.
  const resolveFixedValue = (input) => {
    const current = fixedInputs[input.id]
    if (current !== undefined) return current
    if (input.defaultValue !== undefined) return input.defaultValue
    return input.type === 'multiselect' ? [] : ''
  }

  // Derived view of the CSV: which row is the header (if any), and the data rows
  const csvHeaders = csvHasHeader ? csvRawRows?.[0] : null
  const csvDataRows = csvHasHeader ? csvRawRows?.slice(1) : csvRawRows

  const recomputeItemsFromCsv = (rawRows, hasHeader, columnIndex) => {
    const dataRows = hasHeader ? rawRows.slice(1) : rawRows
    setItems(dataRows.map((r) => r[columnIndex]).filter(Boolean))
  }

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (evt) => {
      const text = evt.target.result
      if (file.name.toLowerCase().endsWith('.csv')) {
        const parsed = parseCSV(text)
        setCsvRawRows(parsed.rows)
        setCsvHasHeader(false) // safe default: never assume a header, never drop the first row
        setCsvColumnIndex(0)
        setItems(parsed.rows.map((r) => r[0]).filter(Boolean))
      } else {
        setCsvRawRows(null)
        setItems(parsePastedLines(text))
      }
    }
    reader.readAsText(file)
  }

  const handlePasteChange = (val) => {
    setRawPaste(val)
    setCsvRawRows(null)
    setItems(parsePastedLines(val))
  }

  const handleCsvColumnChange = (indexStr) => {
    const index = Number(indexStr)
    setCsvColumnIndex(index)
    if (csvRawRows) {
      recomputeItemsFromCsv(csvRawRows, csvHasHeader, index)
    }
  }

  const handleToggleCsvHeader = () => {
    const next = !csvHasHeader
    setCsvHasHeader(next)
    if (csvRawRows) {
      recomputeItemsFromCsv(csvRawRows, next, csvColumnIndex)
    }
  }

  const canRun = () => {
    if (!apiKey || items.length === 0 || items.length > MAX_BATCH_SIZE || !batchFieldId)
      return false
    return agent.inputs
      .filter((i) => i.required && i.id !== batchFieldId)
      .every((i) => {
        const v = resolveFixedValue(i)
        if (Array.isArray(v)) return v.length > 0
        return v && String(v).trim() !== ''
      })
  }

  const startBatch = async (indexes, sourceItems, { reset = false } = {}) => {
    if (indexes.length === 0) return

    setRunning(true)
    setHasRun(true)

    if (reset) {
      setResults(sourceItems.map((item) => ({ input: item, status: 'waiting' })))
    } else {
      setResults((prev) =>
        prev.map((row, index) =>
          indexes.includes(index)
            ? { ...row, status: 'waiting', output: undefined, error: undefined }
            : row
        )
      )
    }

    const runToken = runTokenRef.current + 1
    runTokenRef.current = runToken
    const controller = new AbortController()
    abortControllerRef.current = controller

    const onItemUpdate = (localIndex, patch) => {
      if (!mountedRef.current || runTokenRef.current !== runToken) return
      const targetIndex = indexes[localIndex]
      setResults((prev) =>
        prev.map((row, index) => (index === targetIndex ? { ...row, ...patch } : row))
      )
    }

    // Include resolved defaults for any fixed field the user never touched,
    // so the run payload matches what's actually shown in the UI.
    const mergedFixedInputs = Object.fromEntries(
      otherFields.map((input) => [input.id, resolveFixedValue(input)])
    )

    try {
      await runBatch({
        items: indexes.map((index) => sourceItems[index]),
        agent,
        fixedInputs: mergedFixedInputs,
        batchFieldId,
        provider,
        model: selectedModel,
        apiKey,
        systemPrompt,
        concurrency: 3,
        onItemUpdate,
        signal: controller.signal,
      })
    } finally {
      if (runTokenRef.current === runToken) {
        if (mountedRef.current) setRunning(false)
        if (abortControllerRef.current === controller) abortControllerRef.current = null
      }
    }
  }

  const handleRun = () =>
    startBatch(
      items.map((_, index) => index),
      items,
      { reset: true }
    )

  const retryIndexes = results
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.status !== 'done' && row.status !== 'running')
    .map(({ index }) => index)

  const handleRetry = () =>
    startBatch(
      retryIndexes,
      results.map((row) => row.input)
    )

  const handleStop = () => {
    const controller = abortControllerRef.current
    abortControllerRef.current = null
    if (controller) controller.abort()
    setResults((prev) =>
      prev.map((row) => (row.status === 'running' ? { ...row, status: 'cancelled' } : row))
    )
    setRunning(false)
  }

  const hasBatchContents =
    rawPaste.trim() !== '' ||
    items.length > 0 ||
    results.length > 0 ||
    Object.keys(fixedInputs).length > 0

  const handleClear = () => {
    if (running) return
    clearBatchState(agent.id)
    setBatchFieldId(defaultBatchFieldId)
    setFixedInputs({})
    setRawPaste('')
    setItems([])
    setCsvRawRows(null)
    setCsvHasHeader(false)
    setCsvColumnIndex(0)
    setResults([])
    setHasRun(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const completedCount = results.filter((r) => r.status === 'done' || r.status === 'failed').length

  return (
    <div className="space-y-4">
      {persistenceError && (
        <p
          role="alert"
          className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          {persistenceError}
        </p>
      )}

      {/* Batch field selector (only shown if there's a choice to make) */}
      {batchableFields.length > 1 && (
        <div>
          <label className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1.5">
            Which field varies per item?
          </label>
          <CustomSelect
            label="Field that varies per item"
            value={batchFieldId}
            onChange={setBatchFieldId}
            options={batchableFields.map((f) => ({ value: f.id, label: f.label }))}
            className="w-full sm:w-64"
            triggerClassName="h-9"
          />
        </div>
      )}

      {/* Fixed/shared fields, reused for every item */}
      {otherFields.length > 0 && (
        <div className="space-y-3 p-3 border dark:border-border dark:bg-surface-input/30 border-gray-200 bg-gray-50">
          <p className="text-[11px] font-medium dark:text-text-muted text-gray-400">
            These fields stay the same for every item in the batch:
          </p>
          {otherFields.map((input) => (
            <div key={input.id}>
              <label className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1">
                {input.label}
                {input.required && <span className="text-zinc-900 dark:text-white ml-0.5">*</span>}
              </label>
              {input.type === 'select' ? (
                <CustomSelect
                  label={input.label}
                  value={fixedInputs[input.id] || input.defaultValue || ''}
                  onChange={(val) => updateFixedInput(input.id, val)}
                  options={input.options || []}
                  className="w-full sm:w-64"
                  triggerClassName="h-9"
                />
              ) : input.type === 'multiselect' ? (
                <div role="group" aria-label={input.label} className="flex flex-wrap gap-2">
                  {input.options?.map((opt) => {
                    const selected = (fixedInputs[input.id] || input.defaultValue || []).includes(
                      opt
                    )
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          const current = fixedInputs[input.id] || input.defaultValue || []
                          const willSelect = !current.includes(opt)
                          updateFixedInput(
                            input.id,
                            willSelect ? [...current, opt] : current.filter((o) => o !== opt)
                          )
                          setSelectionAnnouncement(
                            `${opt} ${willSelect ? 'selected' : 'deselected'} for ${input.label}.`
                          )
                        }}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors border
                          ${
                            selected
                              ? 'bg-zinc-900/10 text-zinc-900 border-zinc-900 dark:bg-white/10 dark:text-white dark:border-white'
                              : 'dark:bg-surface-input dark:text-text-secondary dark:border-border bg-white text-gray-500 border-gray-200'
                          }`}
                      >
                        {selected && '✓ '}
                        {opt}
                      </button>
                    )
                  })}
                </div>
              ) : input.type === 'textarea' || input.type === 'code' ? (
                <textarea
                  aria-label={input.label}
                  value={fixedInputs[input.id] ?? input.defaultValue ?? ''}
                  onChange={(e) => updateFixedInput(input.id, e.target.value)}
                  placeholder={input.placeholder}
                  rows={input.type === 'code' ? 8 : 4}
                  spellCheck={input.type !== 'code'}
                  className={`w-full px-3 py-2 text-sm transition-colors resize-y
                    dark:bg-surface-input dark:border-border dark:text-text-primary
                    bg-white border border-gray-200 text-gray-900
                    focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none
                    ${input.type === 'code' ? 'font-mono' : ''}`}
                />
              ) : (
                <input
                  aria-label={input.label}
                  type="text"
                  value={fixedInputs[input.id] ?? input.defaultValue ?? ''}
                  onChange={(e) => updateFixedInput(input.id, e.target.value)}
                  placeholder={input.placeholder}
                  className="w-full h-9 px-3 text-sm transition-colors dark:bg-surface-input dark:border-border dark:text-text-primary bg-white border border-gray-200 text-gray-900 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
                />
              )}
            </div>
          ))}
        </div>
      )}

      {/* Batch input: paste or upload */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {selectionAnnouncement}
      </p>
      <div>
        <label className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1.5">
          Batch items — one per line, or upload a .csv / .txt file
        </label>
        <textarea
          aria-label="Batch items, one per line"
          value={rawPaste}
          onChange={(e) => handlePasteChange(e.target.value)}
          placeholder={'Item 1\nItem 2\nItem 3...'}
          rows={6}
          disabled={running}
          className="w-full px-3 py-2.5 text-sm transition-colors resize-y dark:bg-surface-input dark:border-border dark:text-text-primary bg-gray-50 border border-gray-200 text-gray-900 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none disabled:opacity-60"
        />
        <div className="flex items-center gap-3 mt-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={running}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium dark:bg-surface-input dark:text-text-secondary dark:border-border bg-white border border-gray-200 text-gray-600 hover:text-gray-900 disabled:opacity-60"
          >
            <Upload size={12} />
            Upload .csv / .txt
          </button>
          <input
            aria-label="Upload a CSV or text file of batch items"
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          {items.length > 0 && (
            <span className="text-[11px] dark:text-text-muted text-gray-400">
              {items.length} item{items.length !== 1 ? 's' : ''} detected
            </span>
          )}
        </div>

        {/* Header confirmation (always shown for CSVs) + column picker (multi-column only) */}
        {csvRawRows && csvRawRows.length > 0 && (
          <div className="mt-2 space-y-2">
            <label className="flex items-center gap-2 text-[11px] dark:text-text-secondary text-gray-500 cursor-pointer">
              <input
                type="checkbox"
                checked={csvHasHeader}
                onChange={handleToggleCsvHeader}
                className="accent-zinc-500"
              />
              First row is a header (not a data item)
            </label>
            {csvRawRows[0]?.length > 1 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] dark:text-text-muted text-gray-400">Use column:</span>
                <CustomSelect
                  label="CSV column to use"
                  value={String(csvColumnIndex)}
                  onChange={handleCsvColumnChange}
                  options={
                    csvHasHeader
                      ? csvHeaders.map((h, i) => ({
                          value: String(i),
                          label: h || `Column ${i + 1}`,
                        }))
                      : csvRawRows[0].map((_, i) => ({
                          value: String(i),
                          label: `Column ${i + 1}`,
                        }))
                  }
                  triggerClassName="h-7 text-xs"
                />
              </div>
            )}
            <p className="text-[10px] dark:text-text-muted text-gray-400">
              {csvDataRows?.length || 0} row{csvDataRows?.length !== 1 ? 's' : ''} will be used as
              batch items.
            </p>
          </div>
        )}
      </div>

      {/* Run / Stop / Progress */}
      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <button
            onClick={handleStop}
            className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-black bg-zinc-500 hover:bg-zinc-600 transition-all active:scale-[0.98]"
          >
            <StopCircle size={16} />
            Stop
          </button>
        ) : (
          <button
            onClick={handleRun}
            disabled={!canRun()}
            className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
          >
            <Zap size={16} />
            Run Batch ({items.length})
          </button>
        )}

        {!running && hasBatchContents && (
          <button
            type="button"
            onClick={handleClear}
            title="Remove this agent's saved batch items and results"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium dark:bg-surface-input dark:text-text-secondary dark:border-border bg-white border border-gray-200 text-gray-600 hover:text-gray-900"
          >
            <Trash2 size={13} />
            Clear batch
          </button>
        )}

        {hasRun && !running && retryIndexes.length > 0 && (
          <button
            onClick={handleRetry}
            disabled={!canRun()}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold border border-amber-500/50 text-amber-700 hover:bg-amber-50 dark:text-amber-200 dark:hover:bg-amber-500/10 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Retry unfinished ({retryIndexes.length})
          </button>
        )}

        {hasRun && (
          <span className="text-xs dark:text-text-secondary text-gray-500">
            {completedCount} of {results.length} complete
          </span>
        )}

        {hasRun && !running && completedCount > 0 && (
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={() => exportBatchAsCSV(agent.name, results)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium dark:bg-surface-input dark:text-text-secondary dark:border-border bg-white border border-gray-200 text-gray-600 hover:text-gray-900"
            >
              <Download size={12} />
              Export CSV
            </button>
            <button
              onClick={() => exportBatchAsMarkdown(agent.name, results)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium dark:bg-surface-input dark:text-text-secondary dark:border-border bg-white border border-gray-200 text-gray-600 hover:text-gray-900"
            >
              <FileText size={12} />
              Export Markdown
            </button>
          </div>
        )}
      </div>

      {/* Results list */}
      {hasRun && (
        <div className="space-y-2">
          {results.map((r, i) => (
            <div
              key={i}
              className=" border dark:bg-surface-card dark:border-border bg-white border-gray-200 overflow-hidden"
            >
              <div className="flex items-center gap-2 px-3 py-2 border-b dark:border-border border-gray-100">
                <span className="flex items-center justify-center w-5 h-5 bg-zinc-500/10 text-[10px] font-bold text-zinc-600 dark:text-zinc-300 flex-shrink-0">
                  {i + 1}
                </span>
                <span
                  title={r.input}
                  className="min-w-0 flex-1 truncate text-xs dark:text-text-primary text-gray-900"
                >
                  {r.input}
                </span>
                <StatusIcon status={r.status} />
                <span
                  className={`text-[11px] font-medium capitalize ${STATUS_COLORS[r.status] || ''}`}
                >
                  {r.status}
                </span>
              </div>
              {r.status === 'done' && r.output && (
                <div
                  role="region"
                  tabIndex={0}
                  aria-label={`Batch result ${i + 1} output, scrollable`}
                  className="px-3 py-2 text-xs dark:text-text-secondary text-gray-600 whitespace-pre-wrap [overflow-wrap:anywhere] max-h-32 overflow-y-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-500"
                >
                  {r.output}
                </div>
              )}
              {r.status === 'failed' && r.error && (
                <div className="px-3 py-2 text-xs text-zinc-400 [overflow-wrap:anywhere]">
                  {r.error}
                </div>
              )}
              {r.status === 'cancelled' && (
                <div className="px-3 py-2 text-xs text-amber-700 dark:text-amber-200">
                  Stopped before completing. Use Retry unfinished to finish this row.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
