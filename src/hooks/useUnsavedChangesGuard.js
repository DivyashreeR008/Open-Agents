import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { UNSAFE_NavigationContext as NavigationContext } from 'react-router-dom'

function historyIndex() {
  const idx = window.history.state?.idx
  return Number.isInteger(idx) ? idx : null
}

/**
 * Warns before the user leaves a page that holds edits which are not stored.
 *
 * While `dirty` is true:
 * - closing or reloading the tab asks the browser to confirm (`beforeunload`);
 * - in-app navigation (links, `navigate()`, the back and forward buttons) is
 *   held back and `pending` becomes true, so the page can render its own
 *   confirmation. `stay()` drops the held navigation, `leave()` carries it out.
 *
 * Nothing about the draft is stored. This works with `BrowserRouter`, which
 * has no `useBlocker`, by wrapping the router's `navigator` for as long as the
 * page is dirty.
 */
export function useUnsavedChangesGuard(dirty) {
  const { navigator } = useContext(NavigationContext)
  const [pending, setPending] = useState(false)
  const resume = useRef(null)
  const lastIndex = useRef(null)
  const ignorePop = useRef(0)
  const allowPop = useRef(false)

  useEffect(() => {
    if (!dirty) return undefined
    const onBeforeUnload = (event) => {
      event.preventDefault()
      // Some browsers only show the prompt when returnValue is set.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  useEffect(() => {
    if (!dirty || !navigator) return undefined

    const original = {}
    const hold = (name) => {
      if (typeof navigator[name] !== 'function') return
      original[name] = navigator[name]
      navigator[name] = (...args) => {
        resume.current = () => original[name].apply(navigator, args)
        setPending(true)
      }
    }
    ;['push', 'replace', 'go'].forEach(hold)

    return () => {
      Object.entries(original).forEach(([name, fn]) => {
        navigator[name] = fn
      })
    }
  }, [dirty, navigator])

  // The browser's own back and forward buttons never go through the navigator.
  // The router listens for popstate on window too, so listen in the capture
  // phase, stop it there and put the history position back.
  useEffect(() => {
    if (!dirty) return undefined
    lastIndex.current = historyIndex()

    const onPopState = (event) => {
      if (ignorePop.current > 0) {
        ignorePop.current -= 1
        event.stopImmediatePropagation()
        return
      }
      if (allowPop.current) {
        allowPop.current = false
        return
      }
      const next = historyIndex()
      const previous = lastIndex.current
      if (next === null || previous === null || next === previous) return
      event.stopImmediatePropagation()
      const delta = next - previous
      ignorePop.current += 1
      window.history.go(-delta)
      resume.current = () => {
        allowPop.current = true
        window.history.go(delta)
      }
      setPending(true)
    }

    window.addEventListener('popstate', onPopState, true)
    return () => window.removeEventListener('popstate', onPopState, true)
  }, [dirty])

  const stay = useCallback(() => {
    resume.current = null
    setPending(false)
  }, [])

  const leave = useCallback(() => {
    const run = resume.current
    resume.current = null
    setPending(false)
    // Release the hold first: the page is about to be treated as clean.
    run?.()
  }, [])

  return { pending, stay, leave }
}
