import { useEffect } from 'react'
import { liftBootScreen } from '../lib/bootScreen'
import { useAgents } from '../lib/useAgents'

const MAX_WAIT_MS = 4000

/**
 * Renders nothing. Placed inside the route Suspense boundary, its effect only
 * runs once the page itself has rendered, and it then waits for the agents so
 * the curtain lifts on a finished page. A slow catalogue cannot hold it shut.
 */
export default function BootReady() {
  const { loading } = useAgents()

  useEffect(() => {
    if (!loading) {
      liftBootScreen()
      return undefined
    }
    const timer = window.setTimeout(liftBootScreen, MAX_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [loading])

  return null
}
