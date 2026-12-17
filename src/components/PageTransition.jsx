import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * PageTransition: a thin red bar across the top confirms a route change. The
 * page itself is never covered or dimmed, so it can be read and used at once.
 */
const TRANSITION_MS = 320

export default function PageTransition({ children }) {
  const location = useLocation()
  const prevLocation = useRef(location)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [direction, setDirection] = useState('next')

  useEffect(() => {
    const prev = prevLocation.current
    prevLocation.current = location

    if (prev.pathname !== location.pathname) {
      const reduceMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      if (reduceMotion) {
        setIsTransitioning(false)
        return
      }

      // Determine direction based on pathname comparison
      setDirection(location.pathname > prev.pathname ? 'next' : 'prev')
      setIsTransitioning(true)

      const t = setTimeout(() => {
        setIsTransitioning(false)
      }, TRANSITION_MS)

      return () => clearTimeout(t)
    }
  }, [location])

  return (
    <div className="relative overflow-x-clip">
      {isTransitioning && (
        <div
          className={`fixed inset-x-0 top-0 z-[60] h-[3px] bg-accent pointer-events-none ${
            direction === 'next' ? 'page-transition-overlay-next' : 'page-transition-overlay-prev'
          }`}
        />
      )}

      {/* Page content */}
      <div className="relative z-10 min-h-screen">{children}</div>
    </div>
  )
}
