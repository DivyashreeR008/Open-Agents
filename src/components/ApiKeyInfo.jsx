import { useEffect, useId, useRef, useState } from 'react'
import { Info, ExternalLink } from 'lucide-react'

export default function ApiKeyInfo({ provider, url }) {
  const panelId = useId()
  const wrapper = useRef(null)
  const trigger = useRef(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const open = !dismissed && (hovered || focused)

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      // Close the help only, not a dialog or menu around it.
      event.stopPropagation()
      if (wrapper.current.contains(document.activeElement)) trigger.current.focus()
      setDismissed(true)
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [open])

  return (
    <div
      ref={wrapper}
      className="relative group inline-block ml-2"
      onMouseEnter={() => {
        setHovered(true)
        setDismissed(false)
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setFocused(false)
        setDismissed(false)
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          // Some touch browsers do not focus a button when it is tapped.
          trigger.current.focus()
          setDismissed(false)
        }}
        aria-label={`${provider} API key help`}
        className="cursor-pointer border-0 bg-transparent p-0 text-gray-400 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-500"
      >
        <Info size={16} aria-hidden="true" />
      </button>
      <div
        id={panelId}
        className={`absolute z-50 hidden ${
          dismissed ? '' : 'group-hover:block group-focus-within:block'
        } bg-black text-white text-xs p-3 w-56 max-w-[calc(100vw-2rem)] break-words top-full left-0 shadow-panel`}
      >
        <p className="mb-2">Get your {provider} API key</p>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-zinc-400 underline"
        >
          Open {provider} dashboard
          <ExternalLink size={10} aria-hidden="true" />
          <span className="sr-only">(opens in new tab)</span>
        </a>
      </div>
    </div>
  )
}
