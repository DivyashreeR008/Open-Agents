import { useState, useEffect, useRef } from 'react'
import {
  Settings,
  Eye,
  EyeOff,
  Check,
  X,
  Trash2,
  ExternalLink,
  ShieldCheck,
  KeyRound,
  AlertTriangle,
  Download,
  Clock,
} from 'lucide-react'
import {
  getGlobalKeys,
  saveGlobalKeys,
  clearGlobalKey,
  clearAllGlobalKeys,
  getAvailableProviders,
  getKeyStorageStatus,
  getKeyUsageMetadata,
  getStaleGlobalKeys,
  formatLastUsedLabel,
} from '../lib/globalKeys'
import { clearAutomationKeys } from '../lib/automationsService'
import { apiKeyFieldProps } from '../lib/apiKeyFieldProps'
import { WORKSPACE_EXPORT_VERSION, downloadWorkspaceExport } from '../lib/workspaceExport'
import {
  formatLastExportLabel,
  getWorkspaceHealth,
  setWorkspaceBackupSilenced,
} from '../lib/workspaceHealth'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import StorageUsage from '../components/StorageUsage'
import { getRunNotificationPrivacy, saveRunNotificationPrivacy } from '../lib/runNotifications'
import openaiLogo from '../assets/openai.svg'
import anthropicLogo from '../assets/anthropic.svg'
import geminiLogo from '../assets/gemini.svg'
import openrouterLogo from '../assets/openrouter.svg'

const PROVIDERS = [
  {
    id: 'openai',
    label: 'OpenAI',
    logo: openaiLogo,
    description: 'Powers GPT-4o and GPT-4o Mini',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyLabel: 'Get your key →',
    placeholder: 'sk-...',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    logo: anthropicLogo,
    description: 'Powers Claude Sonnet and Claude Opus',
    keyUrl: 'https://console.anthropic.com/keys',
    keyLabel: 'Get your key →',
    placeholder: 'sk-ant-...',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    logo: geminiLogo,
    description: 'Powers Gemini 2.5 Flash — free tier available',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    keyLabel: 'Get free key →',
    placeholder: 'AIza...',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    logo: openrouterLogo,
    description: 'Access 200+ models through one API',
    keyUrl: 'https://openrouter.ai/keys',
    keyLabel: 'Get your key →',
    placeholder: 'sk-or-...',
  },
]

const PROVIDER_LABEL_BY_ID = Object.fromEntries(
  PROVIDERS.map((provider) => [provider.id, provider.label])
)

function formatProviderList(providerIds) {
  return providerIds.map((id) => PROVIDER_LABEL_BY_ID[id] || id).join(', ')
}

export default function SettingsPage() {
  useDocumentTitle('Settings')

  const [keys, setKeys] = useState({ openai: '', anthropic: '', gemini: '', openrouter: '' })
  const [defaultProvider, setDefaultProvider] = useState('')
  const [showKey, setShowKey] = useState({
    openai: false,
    anthropic: false,
    gemini: false,
    openrouter: false,
  })
  const [savedStatus, setSavedStatus] = useState({
    openai: false,
    anthropic: false,
    gemini: false,
    openrouter: false,
  })
  const [usageMeta, setUsageMeta] = useState(() => getKeyUsageMetadata())
  const [staleKeys, setStaleKeys] = useState(() => getStaleGlobalKeys())
  const [saveMessage, setSaveMessage] = useState('')
  const [messageTone, setMessageTone] = useState('success')
  const [announcement, setAnnouncement] = useState('')
  const [storageStatus, setStorageStatus] = useState(() => getKeyStorageStatus())
  const [workspaceHealth, setWorkspaceHealth] = useState(() => getWorkspaceHealth())
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [notificationPrivacy, setNotificationPrivacy] = useState(getRunNotificationPrivacy)
  const [notificationMessage, setNotificationMessage] = useState('')
  const [confirmClearProvider, setConfirmClearProvider] = useState(null)
  const messageTimer = useRef(null)
  const clearAllTriggerRef = useRef(null)
  const clearAllConfirmRef = useRef(null)
  const restoreClearAllFocus = useRef(false)

  const handleExportWorkspace = () => {
    try {
      const { filename } = downloadWorkspaceExport()
      setWorkspaceHealth(getWorkspaceHealth())
      showMessage(
        `Workspace exported to ${filename}. Provider keys and the encrypted automation vault were not included.`
      )
    } catch {
      showMessage(
        'The workspace export could not be created. Allow downloads for this page and try again.',
        'error'
      )
    }
  }

  const handleToggleBackupReminders = (silence) => {
    const { ok } = setWorkspaceBackupSilenced(silence)
    setWorkspaceHealth(getWorkspaceHealth())
    if (!ok) {
      showMessage(
        'Backup reminder preference could not be saved because browser storage is unavailable.',
        'error'
      )
      return
    }
    showMessage(
      silence ? 'Workspace backup reminders silenced.' : 'Workspace backup reminders resumed.'
    )
  }

  const refreshUsageState = () => {
    setUsageMeta(getKeyUsageMetadata())
    setStaleKeys(getStaleGlobalKeys())
  }

  const showMessage = (message, tone = 'success') => {
    if (messageTimer.current) clearTimeout(messageTimer.current)
    setAnnouncement(message)
    setSaveMessage(message)
    setMessageTone(tone)
    messageTimer.current = setTimeout(() => {
      setSaveMessage('')
      messageTimer.current = null
    }, 5000)
  }

  useEffect(
    () => () => {
      if (messageTimer.current) clearTimeout(messageTimer.current)
    },
    []
  )

  useEffect(() => {
    const refreshHealth = () => setWorkspaceHealth(getWorkspaceHealth())
    window.addEventListener('storage', refreshHealth)
    window.addEventListener('focus', refreshHealth)
    return () => {
      window.removeEventListener('storage', refreshHealth)
      window.removeEventListener('focus', refreshHealth)
    }
  }, [])

  useEffect(() => {
    if (confirmClearAll) {
      clearAllConfirmRef.current?.focus()
    } else if (restoreClearAllFocus.current) {
      restoreClearAllFocus.current = false
      clearAllTriggerRef.current?.focus()
    }
  }, [confirmClearAll])

  const closeClearAll = () => {
    restoreClearAllFocus.current = true
    setConfirmClearAll(false)
  }

  useEffect(() => {
    const stored = getGlobalKeys()
    setKeys({
      openai: stored.openai || '',
      anthropic: stored.anthropic || '',
      gemini: stored.gemini || '',
      openrouter: stored.openrouter || '',
    })
    setDefaultProvider(stored.defaultProvider || '')
    setSavedStatus({
      openai: !!stored.openai,
      anthropic: !!stored.anthropic,
      gemini: !!stored.gemini,
      openrouter: !!stored.openrouter,
    })
    refreshUsageState()
  }, [])

  const availableForDefault = getAvailableProviders()
  const staleProviderSet = new Set(staleKeys.map((entry) => entry.provider))
  const storageWarning = !storageStatus.sessionAvailable
    ? 'API keys cannot be saved because browser storage is unavailable or full. Allow site data for this page or free up space, then reload. You can still enter a key for a single run on an agent page.'
    : !storageStatus.localAvailable
      ? 'API keys can be saved for this tab, but the default provider preference cannot be saved because local storage is unavailable or full.'
      : ''

  const handleSave = () => {
    try {
      const {
        stored = [],
        skipped = [],
        failed = [],
        defaultProviderFailed = false,
      } = saveGlobalKeys({
        ...keys,
        defaultProvider,
      }) || {}
      const current = getGlobalKeys()
      setSavedStatus({
        openai: !!current.openai,
        anthropic: !!current.anthropic,
        gemini: !!current.gemini,
        openrouter: !!current.openrouter,
      })
      refreshUsageState()
      setStorageStatus(getKeyStorageStatus())

      const parts = []
      if (stored.length > 0) {
        parts.push(`Saved keys for ${formatProviderList(stored)}.`)
      }
      if (failed.length > 0) {
        parts.push(
          stored.length > 0
            ? `Could not save keys for ${formatProviderList(failed)} because browser storage is unavailable or full.`
            : 'Keys could not be saved because browser storage is unavailable or full.'
        )
      }
      if (defaultProviderFailed) {
        parts.push('The default provider preference could not be saved.')
      }
      if (stored.length === 0 && failed.length === 0) {
        parts.push('No keys were saved. Enter a key for at least one provider.')
      }
      if (skipped.length > 0) {
        parts.push(`Skipped empty fields: ${formatProviderList(skipped)}.`)
      }
      if (failed.length > 0 || defaultProviderFailed) {
        parts.push('Allow site data for this page or free up space, then try again.')
      }
      showMessage(parts.join(' '), failed.length > 0 || defaultProviderFailed ? 'error' : 'success')
    } catch {
      setStorageStatus(getKeyStorageStatus())
      showMessage(
        'Keys could not be saved. Check that browser storage is available and try again.',
        'error'
      )
    }
  }

  const handleClearKey = async (provider) => {
    clearGlobalKey(provider)
    setKeys((prev) => ({ ...prev, [provider]: '' }))
    setSavedStatus((prev) => ({ ...prev, [provider]: false }))
    setConfirmClearProvider(null)
    refreshUsageState()
    if (defaultProvider === provider) {
      setDefaultProvider('')
    }

    try {
      const clearedJobs = await clearAutomationKeys(provider)
      showMessage(
        clearedJobs > 0
          ? `Key and ${clearedJobs} scheduled job ${clearedJobs === 1 ? 'copy' : 'copies'} cleared.`
          : 'Key cleared.'
      )
    } catch {
      showMessage('Key cleared, but scheduled job credentials could not be removed.')
    }
  }

  const handleClearStaleKeys = async () => {
    const targets = staleKeys.map((entry) => entry.provider)
    if (targets.length === 0) return

    targets.forEach((provider) => clearGlobalKey(provider))
    setKeys((prev) => {
      const next = { ...prev }
      targets.forEach((provider) => {
        next[provider] = ''
      })
      return next
    })
    setSavedStatus((prev) => {
      const next = { ...prev }
      targets.forEach((provider) => {
        next[provider] = false
      })
      return next
    })
    if (targets.includes(defaultProvider)) {
      setDefaultProvider('')
    }
    refreshUsageState()

    try {
      const counts = await Promise.all(targets.map((provider) => clearAutomationKeys(provider)))
      const totalJobs = counts.reduce((sum, n) => sum + (Number(n) || 0), 0)
      const label = formatProviderList(targets)
      showMessage(
        totalJobs > 0
          ? `Removed unused keys (${label}) and ${totalJobs} scheduled job ${totalJobs === 1 ? 'copy' : 'copies'}.`
          : `Removed unused keys (${label}).`
      )
    } catch {
      showMessage('Removed unused keys, but scheduled job credentials could not be removed.')
    }
  }

  const handleClearAll = async () => {
    clearAllGlobalKeys()
    setKeys({ openai: '', anthropic: '', gemini: '', openrouter: '' })
    setDefaultProvider('')
    setSavedStatus({ openai: false, anthropic: false, gemini: false, openrouter: false })
    setConfirmClearProvider(null)
    refreshUsageState()
    closeClearAll()

    try {
      const clearedJobs = await clearAutomationKeys()
      showMessage(
        clearedJobs > 0
          ? `All saved keys and ${clearedJobs} scheduled job ${clearedJobs === 1 ? 'copy' : 'copies'} cleared.`
          : 'All saved keys and the default provider preference cleared.'
      )
    } catch {
      showMessage('All saved keys cleared, but scheduled job credentials could not be removed.')
    }
  }

  const toggleShow = (provider) => {
    setShowKey((prev) => ({ ...prev, [provider]: !prev[provider] }))
  }

  return (
    <div className="max-w-2xl mx-auto animate-fade-in">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Page header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 bg-zinc-500/10 flex items-center justify-center flex-shrink-0">
          <Settings size={20} className="text-zinc-600 dark:text-zinc-300" />
        </div>
        <div>
          <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary">
            Settings
          </h1>
          <p className="text-xs dark:text-text-secondary text-gray-500">
            Manage your API keys and preferences
          </p>
        </div>
      </div>

      {storageWarning && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2 border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <AlertTriangle size={15} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          <p className="text-xs leading-relaxed">{storageWarning}</p>
        </div>
      )}

      <section className="mb-8 border dark:bg-surface-card dark:border-border bg-white border-gray-200 px-5 py-4">
        <h2 className="text-sm font-bold dark:text-text-primary text-gray-900">
          Browser notification privacy
        </h2>
        <p
          id="notification-privacy-help"
          className="text-xs dark:text-text-secondary text-gray-500 mt-2"
        >
          Private notifications only say that an update is available. Open the app to read run
          details. Detailed notifications can reveal job names and error messages on lock screens,
          shared screens and in notification history. The app cannot detect whether your device is
          unlocked. This preference applies to this browser; email notifications are separate.
        </p>
        <label
          className="block text-xs dark:text-text-primary text-gray-900 mt-3"
          htmlFor="notification-privacy"
        >
          Notification content
        </label>
        <select
          id="notification-privacy"
          aria-describedby="notification-privacy-help"
          value={notificationPrivacy}
          onChange={(event) => {
            try {
              saveRunNotificationPrivacy(event.target.value)
              setNotificationPrivacy(event.target.value)
              setNotificationMessage('Notification preference saved.')
            } catch {
              setNotificationMessage(
                'Could not save the notification preference. Allow browser storage, then try again.'
              )
            }
          }}
          className="mt-2 w-full border border-gray-200 bg-gray-50 text-gray-900 dark:border-border dark:bg-surface-input dark:text-text-primary px-3 py-2 text-xs"
        >
          <option value="private">Private (recommended)</option>
          <option value="detailed">Detailed — may expose private information</option>
        </select>
        <p aria-live="polite" className="text-xs dark:text-text-secondary text-gray-500 mt-2">
          {notificationMessage}
        </p>
      </section>

      {/* ─────────────────────────────────────────── */}
      {/* SECTION 1 — API Keys                        */}
      {/* ─────────────────────────────────────────── */}
      <section className="mb-8 border dark:bg-surface-card dark:border-border bg-white border-gray-200 overflow-hidden">
        <div className="px-5 py-4 border-b dark:border-border border-gray-100">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-zinc-600 dark:text-zinc-300" />
            <h2 className="text-sm font-bold dark:text-text-primary text-gray-900">API Keys</h2>
          </div>
          <p className="text-xs dark:text-text-secondary text-gray-500 mt-0.5">
            Add keys for the providers you use. You only need one to get started.
          </p>
        </div>

        {staleKeys.length > 0 && (
          <div
            role="region"
            aria-label="Unused API keys"
            className="px-5 py-3.5 border-b border-amber-200/80 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <Clock size={13} aria-hidden="true" />
                <span>Unused credentials ({staleKeys.length})</span>
              </div>
              {staleKeys.length > 1 && (
                <button
                  type="button"
                  onClick={handleClearStaleKeys}
                  className="px-2 py-1 text-[11px] font-semibold text-amber-900 border border-amber-300/80 hover:bg-amber-100 dark:text-amber-200 dark:border-amber-800 dark:hover:bg-amber-900/40 transition-colors"
                >
                  Remove all unused
                </button>
              )}
            </div>
            <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 mb-2.5">
              These saved keys have not been used for months. Removing unused credentials keeps your
              active key set small.
            </p>
            <ul className="space-y-1.5">
              {staleKeys.map((entry) => {
                const label = PROVIDER_LABEL_BY_ID[entry.provider] || entry.provider
                return (
                  <li
                    key={entry.provider}
                    className="flex items-center justify-between gap-2 text-xs bg-white/80 dark:bg-surface-card/80 px-2.5 py-1.5 border border-amber-200/70 dark:border-amber-900/50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-gray-800 dark:text-text-primary">
                        {label}
                      </span>
                      <span className="text-[11px] text-amber-800 dark:text-amber-300">
                        {entry.statusLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleClearKey(entry.provider)}
                      aria-label={`Remove unused ${label} key`}
                      className="flex items-center gap-1 text-[11px] font-medium text-amber-900 hover:underline dark:text-amber-200 flex-shrink-0"
                    >
                      <Trash2 size={11} aria-hidden="true" />
                      Remove
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="divide-y dark:divide-border divide-gray-100">
          {PROVIDERS.map((p) => {
            const isStale = savedStatus[p.id] && staleProviderSet.has(p.id)
            const lastUsedLabel = savedStatus[p.id] ? formatLastUsedLabel(usageMeta[p.id]) : ''

            return (
              <div key={p.id} className="px-5 py-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <img
                      src={p.logo}
                      alt={p.label}
                      className={
                        p.id === 'openrouter'
                          ? 'w-5 h-5 flex-shrink-0 invert dark:invert-0'
                          : 'w-5 h-5 flex-shrink-0'
                      }
                    />
                    <span className="text-sm font-semibold dark:text-text-primary text-gray-800">
                      {p.label} API Key
                    </span>
                    {savedStatus[p.id] && (
                      <>
                        <span className="flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 bg-zinc-500/10 text-zinc-500 border border-zinc-500/20">
                          <Check size={9} strokeWidth={3} />
                          Saved
                        </span>
                        <span
                          className={`flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 border ${
                            isStale
                              ? 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300'
                              : 'bg-zinc-500/5 text-zinc-500 border-zinc-500/15'
                          }`}
                        >
                          <Clock size={9} aria-hidden="true" />
                          {lastUsedLabel}
                        </span>
                      </>
                    )}
                  </div>
                  {savedStatus[p.id] &&
                    (confirmClearProvider === p.id ? (
                      <div
                        className="flex flex-wrap items-center justify-end gap-1.5"
                        role="group"
                        aria-label={`Confirm clearing ${p.label} key`}
                      >
                        <span className="text-[10px] font-medium text-zinc-500">Clear key?</span>
                        <button
                          onClick={() => handleClearKey(p.id)}
                          aria-label={`Yes, clear ${p.label} key`}
                          className="px-2 py-1 text-[10px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-500/10 dark:text-zinc-200"
                        >
                          Yes, clear
                        </button>
                        <button
                          onClick={() => setConfirmClearProvider(null)}
                          aria-label={`Cancel clearing ${p.label} key`}
                          className="px-2 py-1 text-[10px] font-medium text-zinc-500 transition-colors hover:bg-zinc-500/10"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmClearProvider(p.id)}
                        aria-label={`Clear ${p.label} key`}
                        className="flex items-center gap-1 text-[10px] font-medium text-zinc-400 transition-colors hover:bg-zinc-500/10 hover:text-zinc-500 px-2 py-1"
                      >
                        <X size={11} />
                        Clear
                      </button>
                    ))}
                </div>

                {/* Input row */}
                <div className="relative">
                  <input
                    id={`api-key-${p.id}`}
                    aria-label={`${p.label} API key`}
                    type={showKey[p.id] ? 'text' : 'password'}
                    {...apiKeyFieldProps(`api-key-${p.id}`)}
                    value={keys[p.id]}
                    onChange={(e) => setKeys((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder={savedStatus[p.id] ? '••••••••••••••••••••••••' : p.placeholder}
                    className="w-full h-9 pl-3 pr-10 text-xs font-mono transition-colors dark:bg-surface-input dark:border-border dark:text-text-primary dark:placeholder:text-text-muted bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => toggleShow(p.id)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 dark:text-text-muted text-gray-400 hover:text-black dark:hover:text-white transition-colors"
                    aria-label={`Show ${p.label} API key`}
                    aria-pressed={showKey[p.id]}
                    aria-controls={`api-key-${p.id}`}
                    title={showKey[p.id] ? `Hide ${p.label} API key` : `Show ${p.label} API key`}
                  >
                    {showKey[p.id] ? (
                      <EyeOff size={14} aria-hidden="true" />
                    ) : (
                      <Eye size={14} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Description + link */}
                <div className="flex items-center justify-between mt-1.5">
                  <span className="text-[11px] dark:text-text-muted text-gray-400">
                    {p.description}
                  </span>
                  <a
                    href={p.keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[11px] font-medium text-zinc-900 dark:text-white hover:underline transition-colors"
                  >
                    {p.keyLabel}
                    <ExternalLink size={10} aria-hidden="true" />
                    <span className="sr-only">(opens in new tab)</span>
                  </a>
                </div>
              </div>
            )
          })}
        </div>

        {/* Save button */}
        <div className="px-5 py-4 border-t dark:border-border border-gray-100 flex items-center justify-between">
          {saveMessage ? (
            <span
              className={`text-xs font-medium flex items-center gap-1.5 ${
                messageTone === 'error' ? 'text-amber-700 dark:text-amber-300' : 'text-zinc-500'
              }`}
            >
              {messageTone === 'error' ? (
                <AlertTriangle size={13} aria-hidden="true" />
              ) : (
                <Check size={13} aria-hidden="true" />
              )}
              {saveMessage}
            </span>
          ) : (
            <span />
          )}
          <button
            onClick={handleSave}
            className="flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 transition-all duration-150 active:scale-[0.97]"
          >
            Save Keys
          </button>
        </div>
      </section>

      {/* ─────────────────────────────────────────── */}
      {/* SECTION 2 — Default Provider                */}
      {/* ─────────────────────────────────────────── */}
      <section className="mb-8 border dark:bg-surface-card dark:border-border bg-white border-gray-200 overflow-hidden">
        <div className="px-5 py-4 border-b dark:border-border border-gray-100">
          <h2 className="text-sm font-bold dark:text-text-primary text-gray-900">
            Default Provider
          </h2>
          <p className="text-xs dark:text-text-secondary text-gray-500 mt-0.5">
            This provider is pre-selected on every agent. You can still switch per agent.
          </p>
        </div>

        <div className="px-5 py-4">
          {availableForDefault.length === 0 ? (
            <p className="text-xs dark:text-text-muted text-gray-400">
              Save at least one API key above to set a default provider.
            </p>
          ) : (
            <select
              aria-label="Default provider"
              value={defaultProvider}
              onChange={(e) => {
                const val = e.target.value
                const result = saveGlobalKeys({ defaultProvider: val })
                if (result?.defaultProviderFailed) {
                  setDefaultProvider(getGlobalKeys().defaultProvider || '')
                  setStorageStatus(getKeyStorageStatus())
                  showMessage(
                    'The default provider preference could not be saved because browser storage is unavailable or full. Allow site data for this page or free up space, then try again.',
                    'error'
                  )
                  return
                }
                setDefaultProvider(val)
                showMessage(
                  val
                    ? `Default provider set to ${PROVIDER_LABEL_BY_ID[val] || val}.`
                    : 'Default provider cleared.'
                )
              }}
              className="w-full sm:w-64 h-9 px-3 text-sm transition-colors dark:bg-surface-input dark:border-border dark:text-text-primary bg-gray-50 border border-gray-200 text-gray-900 focus:ring-1 focus:ring-zinc-500/40 focus:border-zinc-500 outline-none"
            >
              <option value="">Select a default provider...</option>
              {availableForDefault.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {/* ─────────────────────────────────────────── */}
      {/* SECTION 3 — Workspace backup                */}
      {/* ─────────────────────────────────────────── */}
      <section className="mb-8 border dark:bg-surface-card dark:border-border bg-white border-gray-200 overflow-hidden">
        <div className="px-5 py-4 border-b dark:border-border border-gray-100">
          <h2 className="text-sm font-bold dark:text-text-primary text-gray-900">
            Workspace backup
          </h2>
          <p className="text-xs dark:text-text-secondary text-gray-500 mt-0.5">
            Favorites, collections, recent agents, run and prompt history, automations, marketplace
            activity, ratings, analytics, workflows, and preferences all live in this browser.
          </p>
        </div>

        <div className="px-5 py-4">
          <p className="mb-3 text-xs dark:text-text-secondary text-gray-600 leading-relaxed">
            Write all of it to one JSON file you can keep, inspect, or carry to another machine. The
            file records schema version {WORKSPACE_EXPORT_VERSION} and the moment it was made.
            Provider API keys and the encrypted automation vault are never included. Because
            workspace data stays in this browser only, clearing site data, switching devices, or
            closing private windows removes it unless you keep a backup file.
          </p>

          <div
            data-testid="workspace-health-summary"
            className="mb-4 border border-gray-200 dark:border-border bg-gray-50 dark:bg-surface-hover p-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="font-semibold text-gray-900 dark:text-text-primary">
                Workspace health:{' '}
                {workspaceHealth.status === 'healthy'
                  ? 'Up to date'
                  : workspaceHealth.status === 'changes'
                    ? 'Changes since last export'
                    : workspaceHealth.status === 'needs-backup'
                      ? 'Backup recommended'
                      : 'Nothing stored yet'}
              </span>
              <span className="text-gray-500 dark:text-text-secondary">
                {workspaceHealth.totalEntries} item{workspaceHealth.totalEntries === 1 ? '' : 's'}{' '}
                in browser
              </span>
            </div>
            <p className="text-gray-600 dark:text-text-secondary">
              Last export:{' '}
              <span className="font-medium text-gray-900 dark:text-text-primary">
                {formatLastExportLabel(workspaceHealth.lastExportedAt)}
              </span>
              {workspaceHealth.daysSinceExport !== null && (
                <span>
                  {' '}
                  (
                  {workspaceHealth.daysSinceExport === 0
                    ? 'today'
                    : `${workspaceHealth.daysSinceExport}d ago`}
                  )
                </span>
              )}
            </p>
            <p className="mt-1 text-gray-600 dark:text-text-secondary">
              {workspaceHealth.lastExportedAt ? (
                workspaceHealth.changedSections.length === 0 ? (
                  'No changes recorded since the last export.'
                ) : (
                  <>
                    Changed since last export: {workspaceHealth.changedSections.length} area
                    {workspaceHealth.changedSections.length === 1 ? '' : 's'} (
                    {workspaceHealth.entryDelta >= 0 ? '+' : ''}
                    {workspaceHealth.entryDelta} net entries across{' '}
                    {workspaceHealth.changedSections.map((s) => s.label).join(', ')}).
                  </>
                )
              ) : workspaceHealth.totalEntries > 0 ? (
                `${workspaceHealth.totalEntries} ${workspaceHealth.totalEntries === 1 ? 'entry' : 'entries'} across ${workspaceHealth.sectionCount} ${workspaceHealth.sectionCount === 1 ? 'area' : 'areas'} not yet exported.`
              ) : (
                'Create favorites, collections, or run history first to have data to back up.'
              )}
            </p>

            {workspaceHealth.showReminder && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 dark:border-border pt-2">
                <p className="text-gray-700 dark:text-text-secondary">
                  Keep a periodic JSON export if you clear browser data or move between machines.
                </p>
                <button
                  type="button"
                  onClick={() => handleToggleBackupReminders(true)}
                  className="text-xs underline text-gray-600 hover:text-gray-900 dark:text-text-muted dark:hover:text-white"
                >
                  Silence reminder
                </button>
              </div>
            )}

            {workspaceHealth.silenced && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 dark:border-border pt-2">
                <p className="text-gray-500 dark:text-text-muted">Backup reminders are silenced.</p>
                <button
                  type="button"
                  onClick={() => handleToggleBackupReminders(false)}
                  className="text-xs underline text-gray-600 hover:text-gray-900 dark:text-text-muted dark:hover:text-white"
                >
                  Resume reminders
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportWorkspace}
            className="flex items-center gap-2 h-8 px-3 text-sm font-medium transition-colors text-zinc-900 border border-zinc-300 hover:bg-zinc-500/10 dark:text-white dark:border-border"
          >
            <Download size={15} aria-hidden="true" />
            Export workspace data
          </button>
        </div>
      </section>

      {/* ─────────────────────────────────────────── */}
      {/* SECTION 4 — Privacy                         */}
      {/* ─────────────────────────────────────────── */}
      <StorageUsage />

      <section className=" border dark:bg-surface-card dark:border-border bg-white border-gray-200 overflow-hidden">
        <div className="px-5 py-4 border-b dark:border-border border-gray-100">
          <h2 className="text-sm font-bold dark:text-text-primary text-gray-900">Privacy</h2>
        </div>

        <div className="px-5 py-4">
          <div className="flex items-start gap-3 mb-5 p-3 dark:bg-surface-hover bg-gray-50">
            <ShieldCheck size={16} className="text-zinc-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs dark:text-text-secondary text-gray-600 leading-relaxed">
              Saved provider keys last for this tab and are removed after eight hours or when the
              tab closes. Scheduled jobs use a separate encrypted vault in this browser; that key is
              not uploaded. Clearing a key here also removes the matching scheduled-job credential.
              Automation definitions and saved inputs may sync to the configured Supabase project,
              but provider keys are not included in that sync.
            </p>
          </div>

          {confirmClearAll ? (
            <div
              id="clear-all-confirmation"
              role="group"
              aria-label="Confirm clearing all saved keys"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  closeClearAll()
                }
              }}
              className="flex flex-col gap-3 p-3 border border-zinc-500/20 bg-zinc-500/5"
            >
              <p className="text-xs font-medium text-zinc-500">
                Are you sure? This removes all saved provider keys, every credential copy held by
                scheduled jobs, and your default provider preference. Scheduled jobs will stop
                authenticating until a new key is added.
              </p>
              <div className="flex items-center gap-2">
                <button
                  ref={clearAllConfirmRef}
                  onClick={handleClearAll}
                  className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-zinc-500 hover:bg-zinc-600 transition-colors"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Yes, clear all
                </button>
                <button
                  onClick={closeClearAll}
                  className="h-8 px-3 text-xs font-medium transition-colors dark:text-text-secondary dark:hover:bg-surface-hover text-gray-600 hover:bg-gray-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              ref={clearAllTriggerRef}
              onClick={() => setConfirmClearAll(true)}
              aria-expanded={confirmClearAll}
              className="flex items-center gap-2 h-8 px-3 text-sm font-medium transition-colors text-zinc-500 border border-zinc-500/20 hover:bg-zinc-500/10"
            >
              <Trash2 size={15} aria-hidden="true" />
              Clear All Keys
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
