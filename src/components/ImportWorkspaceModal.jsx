import { useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, Upload, X } from 'lucide-react'
import {
  MAX_WORKSPACE_IMPORT_BYTES,
  applyWorkspaceImport,
  parseWorkspaceImport,
} from '../lib/workspaceImport'

export default function ImportWorkspaceModal({ onClose, onRestored }) {
  const titleId = useId()
  const descId = useId()
  const [preview, setPreview] = useState(null)
  const [mode, setMode] = useState('merge')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [error, setError] = useState('')
  const readIdRef = useRef(0)
  const fileInputRef = useRef(null)
  const openerRef = useRef(null)

  useEffect(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    fileInputRef.current?.focus()
    return () => {
      if (openerRef.current && openerRef.current.isConnected) {
        openerRef.current.focus()
      }
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleFileChange = async (event) => {
    const input = event.target
    const file = input.files?.[0]
    const readId = readIdRef.current + 1
    readIdRef.current = readId

    // Allow selecting the same file again after fixing or retrying.
    input.value = ''
    setPreview(null)
    setError('')
    setConfirmReplace(false)

    if (!file) return

    if (file.size > MAX_WORKSPACE_IMPORT_BYTES) {
      setError('The file is too large to be a workspace export.')
      return
    }

    let text
    try {
      text = await file.text()
    } catch {
      if (readId === readIdRef.current) setError('Could not read that file.')
      return
    }

    if (readId !== readIdRef.current) return

    const result = parseWorkspaceImport(text)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setPreview(result)
  }

  const handleModeChange = (nextMode) => {
    setMode(nextMode)
    setConfirmReplace(false)
    setError('')
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (!preview) {
      setError('Choose a workspace export file first.')
      return
    }
    if (mode === 'replace' && !confirmReplace) {
      setError('Confirm that you want to replace your existing workspace data.')
      return
    }

    const result = applyWorkspaceImport(preview, { mode })
    if (!result.ok) {
      setError(result.error)
      return
    }
    onRestored(result)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto border border-gray-200 bg-white p-5 shadow-xl dark:border-border dark:bg-surface-card"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-sm font-bold text-gray-900 dark:text-text-primary">
              Restore workspace backup
            </h2>
            <p id={descId} className="mt-1 text-xs text-gray-500 dark:text-text-secondary">
              Choose a JSON file exported from Open Agents. API keys and the encrypted automation
              vault are never touched.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close restore workspace dialog"
            className="p-1 text-gray-400 hover:text-gray-700 dark:text-text-muted dark:hover:text-text-primary"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <label className="block text-xs font-medium text-gray-700 dark:text-text-secondary">
            Workspace backup file (.json)
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              aria-invalid={error ? 'true' : undefined}
              onChange={handleFileChange}
              className="mt-2 block w-full text-xs text-gray-700 dark:text-text-secondary"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
            >
              <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {preview && (
            <div
              className="space-y-3 border border-gray-200 p-3 text-xs dark:border-border"
              aria-live="polite"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-gray-900 dark:text-text-primary">
                  Preview ({preview.sections.length}{' '}
                  {preview.sections.length === 1 ? 'section' : 'sections'})
                </p>
                {preview.exportedAt && (
                  <span className="text-[11px] text-gray-500 dark:text-text-secondary">
                    Exported {preview.exportedAt.slice(0, 10)}
                  </span>
                )}
              </div>

              <table className="w-full text-left text-[11px]">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-border">
                    <th scope="col" className="pb-1 font-medium text-gray-500">
                      Section
                    </th>
                    <th scope="col" className="pb-1 text-right font-medium text-gray-500">
                      Existing
                    </th>
                    <th scope="col" className="pb-1 text-right font-medium text-gray-500">
                      Incoming
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-border">
                  {preview.sections.map((section) => (
                    <tr key={section.id}>
                      <th
                        scope="row"
                        className="py-1 font-normal text-gray-800 dark:text-text-primary"
                      >
                        {section.label}
                      </th>
                      <td className="py-1 text-right text-gray-500 dark:text-text-secondary">
                        {section.existingEntries}
                      </td>
                      <td className="py-1 text-right font-medium text-gray-900 dark:text-text-primary">
                        {section.incomingEntries}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {preview.skippedKeys.length > 0 && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Skipped {preview.skippedKeys.length} unsupported or excluded{' '}
                  {preview.skippedKeys.length === 1 ? 'key' : 'keys'}.
                </p>
              )}

              <fieldset className="space-y-2 border-t border-gray-100 pt-3 dark:border-border">
                <legend className="text-xs font-semibold text-gray-900 dark:text-text-primary">
                  Restore mode
                </legend>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="workspace-restore-mode"
                    value="merge"
                    checked={mode === 'merge'}
                    onChange={() => handleModeChange('merge')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="font-medium text-gray-900 dark:text-text-primary">
                      Merge
                    </strong>{' '}
                    — Keep existing records and add incoming data (incoming wins on matching IDs or
                    preference keys).
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="workspace-restore-mode"
                    value="replace"
                    checked={mode === 'replace'}
                    onChange={() => handleModeChange('replace')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="font-medium text-gray-900 dark:text-text-primary">
                      Replace
                    </strong>{' '}
                    — Clear existing workspace data and restore only what is in this file. Provider
                    keys and the vault are never removed.
                  </span>
                </label>
              </fieldset>

              {mode === 'replace' && (
                <label className="flex items-start gap-2 border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplace}
                    onChange={(event) => setConfirmReplace(event.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I understand this will replace my existing workspace data with the contents of
                    this backup.
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-text-secondary dark:hover:bg-surface-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!preview || (mode === 'replace' && !confirmReplace)}
              className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold bg-black text-white hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-white dark:text-black dark:hover:bg-zinc-200 transition-colors"
            >
              <Upload size={13} aria-hidden="true" />
              {mode === 'replace' ? 'Replace workspace data' : 'Restore workspace data'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
