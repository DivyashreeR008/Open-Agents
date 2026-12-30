import { useId, useRef } from 'react'
import { AlertTriangle, CheckCircle2, Lock, Upload, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus'

export default function ImportAutomationsModal({ isOpen, preview, onConfirm, onCancel }) {
  const panelRef = useRef(null)
  const titleId = useId()
  const descId = useId()

  useDialogFocus(panelRef, { active: isOpen, onClose: onCancel })

  if (!isOpen || !preview) return null

  const { toImport = [], skippedDuplicates = [], strippedSecretsCount = 0 } = preview
  const importCount = toImport.length
  const skippedCount = skippedDuplicates.length

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto bg-white dark:bg-surface-card border border-gray-200 dark:border-border shadow-2xl p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-zinc-500/15 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
              <Upload size={18} aria-hidden="true" />
            </div>
            <div>
              <h2
                id={titleId}
                className="font-display text-lg font-semibold text-zinc-900 dark:text-text-primary"
              >
                Import Automations
              </h2>
              <p id={descId} className="text-xs text-gray-500 dark:text-gray-400">
                Review the backup before anything is added to this browser.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close import preview"
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Summary counts */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 border border-gray-200 dark:border-border bg-gray-50 dark:bg-surface-hover/50">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 block">
              Ready to Import
            </span>
            <span className="text-xl font-extrabold text-zinc-900 dark:text-white tabular-nums">
              {importCount}
            </span>
          </div>
          <div className="p-3 border border-gray-200 dark:border-border bg-gray-50 dark:bg-surface-hover/50">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 block">
              Skipped Duplicates
            </span>
            <span className="text-xl font-extrabold text-zinc-500 tabular-nums">
              {skippedCount}
            </span>
          </div>
        </div>

        {/* Safety note */}
        <div className="p-3 border border-zinc-500/30 bg-zinc-500/10 flex items-start gap-2.5 text-xs text-zinc-800 dark:text-zinc-200">
          <Lock size={15} className="shrink-0 mt-0.5 text-zinc-500" aria-hidden="true" />
          <p>
            API keys and encrypted vault entries are never imported. Imported automations start{' '}
            <strong>paused</strong> with no saved key so nothing runs silently and existing
            automations stay untouched.
          </p>
        </div>

        {strippedSecretsCount > 0 && (
          <div
            role="note"
            className="p-3 border border-amber-500/40 bg-amber-500/10 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100"
          >
            <AlertTriangle
              size={15}
              className="shrink-0 mt-0.5 text-amber-600"
              aria-hidden="true"
            />
            <p>
              {strippedSecretsCount} credential{' '}
              {strippedSecretsCount === 1 ? 'field was' : 'fields were'} detected in the file and
              excluded from import.
            </p>
          </div>
        )}

        {/* Items to import */}
        {importCount > 0 && (
          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Automations to import ({importCount})
            </h3>
            <ul className="divide-y divide-gray-200 dark:divide-border border border-gray-200 dark:border-border max-h-48 overflow-y-auto">
              {toImport.map((item) => (
                <li key={item.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                      {item.agentName} • {item.provider}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300">
                    {item.schedule}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Skipped duplicates */}
        {skippedCount > 0 && (
          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Skipped existing IDs ({skippedCount})
            </h3>
            <ul className="divide-y divide-gray-200 dark:divide-border border border-dashed border-gray-300 dark:border-border max-h-32 overflow-y-auto">
              {skippedDuplicates.map((item) => (
                <li
                  key={item.id}
                  className="p-2 flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400"
                >
                  <span className="truncate">{item.name}</span>
                  <span className="font-mono text-[10px] shrink-0">{item.id}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {importCount === 0 && (
          <div className="p-3 border border-gray-200 dark:border-border text-xs text-gray-600 dark:text-gray-300 flex items-center gap-2">
            <CheckCircle2 size={15} className="text-zinc-500 shrink-0" aria-hidden="true" />
            <span>
              Every automation in this file already exists locally. Nothing will be changed.
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-200 dark:border-border">
          <button
            type="button"
            onClick={onCancel}
            data-autofocus={importCount === 0 ? '' : undefined}
            className="h-8 px-3.5 text-xs font-semibold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-border hover:bg-gray-100 dark:hover:bg-surface-hover transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={importCount === 0}
            data-autofocus={importCount > 0 ? '' : undefined}
            className="h-8 px-3.5 text-xs font-bold text-white bg-zinc-900 hover:bg-zinc-700 dark:bg-white dark:text-black dark:hover:bg-zinc-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {importCount === 1 ? 'Import 1 automation' : `Import ${importCount} automations`}
          </button>
        </div>
      </div>
    </div>
  )
}
