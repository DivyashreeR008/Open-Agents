import React, { useEffect, useRef, useState } from 'react'
import { MAIN_CONTENT_ID } from './SkipToMainContentLink'

const SHOW_AFTER_PX = 600

export default function ScrollToTopButton() {
  const [visible, setVisible] = useState(false)
  const [reduceMotion, setReduceMotion] = useState(false)
  const buttonRef = useRef(null)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e) => setReduceMotion(e.matches)
    setReduceMotion(mq.matches)
    if (mq.addEventListener) mq.addEventListener('change', onChange)
    else mq.addListener(onChange)
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange)
      else mq.removeListener(onChange)
    }
  }, [])

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > SHOW_AFTER_PX)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // A hidden button must not keep keyboard focus, so hand it to the page content.
  // preventScroll stops the focus call from cutting the smooth scroll short.
  useEffect(() => {
    if (visible || document.activeElement !== buttonRef.current) return
    document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true })
  }, [visible])

  const handleClick = () => {
    setVisible(false)
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  const transitionClasses = reduceMotion
    ? ''
    : 'transition-opacity transform duration-300 ease-in-out'
  const visibilityClasses = visible
    ? 'opacity-100 translate-y-0 pointer-events-auto'
    : 'opacity-0 translate-y-2 pointer-events-none'

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label="Back to top"
      aria-hidden={!visible}
      onClick={handleClick}
      tabIndex={visible ? 0 : -1}
      className={`fixed bottom-36 right-5 z-50 w-10 h-10 border border-zinc-300 dark:border-border-light bg-white dark:bg-surface hover:bg-zinc-100 dark:hover:bg-surface-hover flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-zinc-500 dark:focus:ring-offset-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-500 dark:focus-visible:ring-offset-surface ${transitionClasses} ${visibilityClasses} print:hidden`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
        className="w-4 h-4 text-zinc-900 dark:text-text-primary"
      >
        <path
          fillRule="evenodd"
          d="M10 5a1 1 0 01.707.293l4 4a1 1 0 11-1.414 1.414L10 7.414 6.707 10.707A1 1 0 115.293 9.293l4-4A1 1 0 0110 5z"
          clipRule="evenodd"
        />
      </svg>
    </button>
  )
}
