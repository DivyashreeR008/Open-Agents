/**
 * Lifts the loading curtain that index.html paints before the bundle arrives.
 *
 * The first load of a session waits until every letter has landed once, so the
 * name can be read. Later loads never wait: the curtain goes as soon as the
 * page is ready.
 */
const LETTERS_LANDED_MS = 1550
const LIFT_MS = 1100
const SEEN_KEY = 'oa_boot_seen'

function seenThisSession() {
  try {
    const seen = window.sessionStorage.getItem(SEEN_KEY) === '1'
    window.sessionStorage.setItem(SEEN_KEY, '1')
    return seen
  } catch {
    // Blocked storage: treat every load as the first one.
    return false
  }
}

let lifting = false

export function liftBootScreen() {
  const boot = document.getElementById('boot')
  if (!boot || lifting) return
  lifting = true

  // No running animation means reduced motion, so there is nothing to wait for.
  const letter = boot.querySelector('i')?.getAnimations?.()[0]
  const wait =
    letter && !seenThisSession() ? Math.max(0, LETTERS_LANDED_MS - (letter.currentTime ?? 0)) : 0

  window.setTimeout(() => {
    boot.classList.add('is-done')
    window.setTimeout(() => {
      boot.remove()
      lifting = false
    }, LIFT_MS)
  }, wait)
}
