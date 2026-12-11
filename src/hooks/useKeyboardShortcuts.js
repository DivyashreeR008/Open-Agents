import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * A hook to handle keyboard shortcuts globally or within a component.
 * @param {Object} shortcuts - An object where keys are shortcut descriptions (e.g., 'Control+Enter')
 *                             and values are callback functions.
 */
export const useKeyboardShortcuts = (shortcuts) => {
  // Callers usually pass a new object literal on every render. Reading the
  // latest map through a ref keeps one window listener for the lifetime of
  // the component instead of removing and adding it again on each render.
  const shortcutsRef = useRef(shortcuts)
  useLayoutEffect(() => {
    shortcutsRef.current = shortcuts
  })

  useEffect(() => {
    // Whether the bound press that started the current key hold was cancelled.
    let heldPressPrevented = false

    const handleKeyDown = (event) => {
      const bindings = shortcutsRef.current || {}
      const keys = []
      if (event.ctrlKey || event.metaKey) keys.push('Control')
      if (event.altKey) keys.push('Alt')
      if (event.shiftKey) keys.push('Shift')

      // Don't add if it's just a modifier key
      if (!['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) {
        keys.push(event.key === ' ' ? 'Space' : event.key)
      }

      const shortcutStr = keys.join('+')

      // Also support single keys like '/' or '?'
      const singleKey = event.key

      const editableAttribute = event.target?.getAttribute?.('contenteditable')
      const isTyping =
        ['INPUT', 'TEXTAREA'].includes(event.target?.tagName) ||
        event.target?.isContentEditable === true ||
        (editableAttribute !== null &&
          editableAttribute !== undefined &&
          editableAttribute !== 'false')
      // A printable character with no Ctrl/Meta/Alt held is ordinary typing, so it
      // must not fire while the user is in a text field. Keys like Escape keep working.
      const isPlainKey = singleKey.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
      const hasCommandModifier = event.ctrlKey || event.metaKey || event.altKey

      let action = null
      if (bindings[shortcutStr] && !(isPlainKey && isTyping)) {
        action = bindings[shortcutStr]
      } else if (bindings[singleKey] && !isTyping && !hasCommandModifier) {
        // For single keys like '/' or '?', we usually don't want them to fire if we are typing in an input
        action = bindings[singleKey]
      }
      if (!action) return

      // A held key sends repeated keydown events. Run the action once per
      // press; a repeat is only cancelled when the first press was, so the
      // browser does not act on a held Ctrl+K that the page already handled.
      if (event.repeat) {
        if (heldPressPrevented) event.preventDefault()
        return
      }
      action(event)
      heldPressPrevented = event.defaultPrevented
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
