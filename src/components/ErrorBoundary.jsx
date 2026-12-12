import React from 'react'
import { AlertTriangle } from 'lucide-react'

const STORAGE_ERROR_NAMES = new Set([
  'QuotaExceededError',
  'NS_ERROR_DOM_QUOTA_REACHED',
  'SecurityError',
  'InvalidStateError',
])

const STORAGE_MESSAGE_PATTERN =
  /(?:\b(?:local|session)storage\b|\bindexeddb\b|\bquota(?:exceeded)?\b|\bjson\.parse\b|\bunexpected (?:token|end).*\bjson\b|\bstorage (?:access )?(?:is |was )?(?:blocked|denied|unavailable)\b|\bfailed to read (?:saved|stored|local) data\b)/i

const FALLBACK_COPY = {
  app: {
    title: 'Something went wrong',
    description:
      'This screen could not be displayed. Try again, or reload the page if the problem continues.',
  },
  output: {
    title: 'Could not display this output',
    description:
      'The generated response could not be rendered. Try again, or reload the page if the problem continues.',
  },
}

const STORAGE_COPY = {
  title: 'Saved data could not be read',
  description:
    'A browser storage error stopped this screen from loading. Reload the page to try again, or clear the data saved by this site if the problem continues.',
}

const OFFLINE_CHUNK_COPY = {
  title: 'Page resource unavailable offline',
  description:
    'This view could not be loaded because a required script or stylesheet is not cached locally. Reconnect to the internet and try again.',
}

export function isChunkLoadFailure(error) {
  if (!error) return false
  const name = typeof error.name === 'string' ? error.name : ''
  if (name === 'ChunkLoadError') return true
  const message = typeof error.message === 'string' ? error.message : String(error)
  return /(?:failed to fetch dynamically imported module|importing a module script failed|loading chunk \d+ failed|unable to preload css)/i.test(
    message
  )
}

const REPORT_URL =
  'https://github.com/DivyashreeR008/Open-Agents/issues/new?template=bug_report.yml'

function resetKeysChanged(previous, next) {
  if (previous === next) return false
  if (!Array.isArray(previous) || !Array.isArray(next)) return true
  if (previous.length !== next.length) return true
  return previous.some((value, index) => !Object.is(value, next[index]))
}

const PRIMARY_BUTTON =
  'px-4 py-2 bg-zinc-900 text-sm font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-white dark:text-black dark:hover:bg-zinc-200'
const SECONDARY_BUTTON =
  'border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-border dark:text-zinc-300 dark:hover:bg-surface-hover'

export function isStorageFailure(error) {
  if (!error) return false

  const name = typeof error.name === 'string' ? error.name : ''
  if (STORAGE_ERROR_NAMES.has(name)) return true

  const message = typeof error.message === 'string' ? error.message : String(error)
  return STORAGE_MESSAGE_PATTERN.test(message)
}

function reloadPage() {
  if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
    window.location.reload()
  }
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      hasError: false,
      error: null,
      confirmingClear: false,
      componentStack: '',
    }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error, confirmingClear: false }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ componentStack: errorInfo?.componentStack || '' })
    console.error('ErrorBoundary caught an error:', error, errorInfo)
  }

  componentDidUpdate(previousProps) {
    if (this.state.hasError && resetKeysChanged(previousProps.resetKeys, this.props.resetKeys)) {
      this.handleReset()
    }
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      confirmingClear: false,
      componentStack: '',
    })
    this.props.onReset?.()
  }

  handleReload = () => {
    const reload = this.props.onReload || reloadPage
    reload()
  }

  handleClearAndReload = () => {
    try {
      window.localStorage?.clear()
    } catch {
      // The reload can still recover when storage itself is unavailable.
    }

    try {
      window.sessionStorage?.clear()
    } catch {
      // The reload can still recover when storage itself is unavailable.
    }

    this.handleReload()
  }

  render() {
    if (!this.state.hasError) return this.props.children

    const storageFailure = isStorageFailure(this.state.error)
    const chunkFailure = !storageFailure && isChunkLoadFailure(this.state.error)
    const copy = storageFailure
      ? STORAGE_COPY
      : chunkFailure
        ? OFFLINE_CHUNK_COPY
        : FALLBACK_COPY[this.props.variant] || FALLBACK_COPY.app
    const diagnostic = this.state.error?.toString() || 'Unknown error'

    return (
      <div role="alert" className="my-4 border border-zinc-500/30 bg-zinc-500/10 p-6 text-center">
        <AlertTriangle className="mx-auto mb-4 text-zinc-500 dark:text-zinc-400" size={48} />
        <h3 className="mb-2 text-xl font-bold text-gray-900 dark:text-text-primary">
          {copy.title}
        </h3>
        <p className="mb-4 text-sm text-gray-600 dark:text-text-secondary">{copy.description}</p>
        <pre
          aria-label="Error details"
          className="overflow-x-auto whitespace-pre-wrap border border-gray-200 bg-white p-4 text-left text-xs text-gray-700 dark:border-border dark:bg-surface-card dark:text-zinc-300"
        >
          {diagnostic}
        </pre>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {storageFailure ? (
            <>
              <button type="button" onClick={this.handleReload} className={PRIMARY_BUTTON}>
                Reload page
              </button>
              <button
                type="button"
                onClick={() => this.setState({ confirmingClear: true })}
                className={SECONDARY_BUTTON}
              >
                Clear saved data
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={this.handleReset} className={PRIMARY_BUTTON}>
                Try Again
              </button>
              <button type="button" onClick={this.handleReload} className={SECONDARY_BUTTON}>
                Reload page
              </button>
            </>
          )}
        </div>

        {this.state.componentStack && (
          <details className="mx-auto mt-4 max-w-2xl text-left">
            <summary className="cursor-pointer text-xs font-medium text-gray-600 dark:text-text-secondary">
              Component stack
            </summary>
            <pre
              aria-label="Component stack"
              className="mt-2 overflow-x-auto whitespace-pre-wrap border border-gray-200 bg-white p-3 text-left text-[11px] text-gray-600 dark:border-border dark:bg-surface-card dark:text-zinc-400"
            >
              {this.state.componentStack}
            </pre>
          </details>
        )}

        <a
          href={this.props.reportUrl || REPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-block border-b border-current text-xs font-medium text-gray-700 transition-colors hover:text-black dark:text-zinc-300 dark:hover:text-white"
        >
          Report this problem
          <span className="sr-only"> (opens in new tab)</span>
        </a>

        {storageFailure && this.state.confirmingClear && (
          <div className="mt-4 border-t border-zinc-500/30 pt-4">
            <p className="text-xs text-gray-600 dark:text-text-secondary">
              This removes API keys, automations, preferences, and any sign-in state saved by this
              site.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={this.handleClearAndReload} className={PRIMARY_BUTTON}>
                Yes, clear and reload
              </button>
              <button
                type="button"
                onClick={() => this.setState({ confirmingClear: false })}
                className={SECONDARY_BUTTON}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }
}

export default ErrorBoundary
