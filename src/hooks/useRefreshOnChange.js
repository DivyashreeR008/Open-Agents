import { useEffect, useRef } from 'react'
import { ACTIVITY_EVENT } from '../lib/agentActivity'

/**
 * Calls `reload` when stored data changes, instead of on a timer.
 *
 * Changes come from three places: this tab saving (the app announces it with ACTIVITY_EVENT),
 * another tab writing to storage (`storage`), and the page becoming visible again after changes
 * that arrived while it was hidden. While the page is hidden nothing is reloaded; one reload
 * happens when it comes back. `storageKeys` limits which `storage` events count (a null key
 * means storage was cleared, which always counts).
 */
export function useRefreshOnChange(reload, storageKeys = []) {
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  const keysRef = useRef(storageKeys)
  keysRef.current = storageKeys

  useEffect(() => {
    let stale = false

    const refresh = () => {
      if (document.hidden) {
        stale = true
        return
      }
      stale = false
      reloadRef.current()
    }
    const onStorage = (event) => {
      if (event.key === null || keysRef.current.includes(event.key)) refresh()
    }
    const onVisibility = () => {
      if (!document.hidden && stale) refresh()
    }

    window.addEventListener(ACTIVITY_EVENT, refresh)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener(ACTIVITY_EVENT, refresh)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])
}
