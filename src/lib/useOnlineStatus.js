import { useEffect, useRef, useState } from 'react'

export function readNavigatorOnline() {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
    return true
  }
  return navigator.onLine
}

/**
 * Tracks browser connectivity changes with debounced transitions so brief
 * network blips do not flash the UI between online and offline states.
 */
export function useOnlineStatus({ debounceMs = 300, reconnectedBannerMs = 4000 } = {}) {
  const [isOnline, setIsOnline] = useState(() => readNavigatorOnline())
  const [justReconnected, setJustReconnected] = useState(false)
  const isOnlineRef = useRef(isOnline)
  const transitionTimerRef = useRef(null)
  const reconnectedTimerRef = useRef(null)

  useEffect(() => {
    isOnlineRef.current = isOnline
  }, [isOnline])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    const clearTransitionTimer = () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current)
        transitionTimerRef.current = null
      }
    }

    const clearReconnectedTimer = () => {
      if (reconnectedTimerRef.current !== null) {
        window.clearTimeout(reconnectedTimerRef.current)
        reconnectedTimerRef.current = null
      }
    }

    const commitStatus = (nextOnline) => {
      const wasOnline = isOnlineRef.current
      if (wasOnline === nextOnline) return

      isOnlineRef.current = nextOnline
      setIsOnline(nextOnline)

      if (!wasOnline && nextOnline) {
        setJustReconnected(true)
        clearReconnectedTimer()
        if (reconnectedBannerMs > 0) {
          reconnectedTimerRef.current = window.setTimeout(() => {
            setJustReconnected(false)
            reconnectedTimerRef.current = null
          }, reconnectedBannerMs)
        }
      } else if (!nextOnline) {
        clearReconnectedTimer()
        setJustReconnected(false)
      }
    }

    const scheduleStatus = (nextOnline) => {
      clearTransitionTimer()
      if (debounceMs <= 0) {
        commitStatus(nextOnline)
        return
      }
      transitionTimerRef.current = window.setTimeout(() => {
        transitionTimerRef.current = null
        commitStatus(nextOnline)
      }, debounceMs)
    }

    const handleOnline = () => scheduleStatus(true)
    const handleOffline = () => scheduleStatus(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      clearTransitionTimer()
      clearReconnectedTimer()
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [debounceMs, reconnectedBannerMs])

  return {
    isOnline,
    isOffline: !isOnline,
    justReconnected,
  }
}

export default useOnlineStatus
