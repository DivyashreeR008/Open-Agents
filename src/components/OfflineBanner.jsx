import { Wifi, WifiOff } from 'lucide-react'
import { useOnlineStatus } from '../lib/useOnlineStatus'

/**
 * Accessible connectivity banner that informs users when the app is offline,
 * explains which local features still work vs. which require a connection,
 * and briefly confirms when connectivity returns.
 */
export default function OfflineBanner({
  isOnline: forcedIsOnline,
  justReconnected: forcedJustReconnected,
  className = '',
} = {}) {
  const status = useOnlineStatus()

  const isOnline = typeof forcedIsOnline === 'boolean' ? forcedIsOnline : status.isOnline
  const justReconnected =
    typeof forcedJustReconnected === 'boolean' ? forcedJustReconnected : status.justReconnected

  if (isOnline && !justReconnected) {
    return null
  }

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={`border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 ${className} print:hidden`}
      >
        <div className="flex items-start gap-3">
          <WifiOff
            size={16}
            aria-hidden="true"
            className="mt-0.5 flex-shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold">You are offline</p>
            <p className="leading-relaxed text-amber-900/90 dark:text-amber-200/90">
              You can browse the agent catalog, suites, collections, workflows, prompt history, and
              settings. Running live AI agents, cloud sync, and scheduled automations require an
              internet connection.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-950 dark:text-emerald-100 ${className} print:hidden`}
    >
      <div className="flex items-center gap-2.5">
        <Wifi
          size={15}
          aria-hidden="true"
          className="flex-shrink-0 text-emerald-600 dark:text-emerald-400"
        />
        <p className="font-medium">
          Back online — live AI runs, cloud sync, and automations are available again.
        </p>
      </div>
    </div>
  )
}
