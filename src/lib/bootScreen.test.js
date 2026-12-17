import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const html = readFileSync('index.html', 'utf8')

function mountCurtain(currentTime) {
  document.body.innerHTML = '<div id="boot"><span><i>O</i></span></div>'
  const letter = document.querySelector('#boot i')
  letter.getAnimations = () => (currentTime == null ? [] : [{ currentTime }])
  return document.getElementById('boot')
}

describe('loading curtain', () => {
  let liftBootScreen

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.resetModules()
    sessionStorage.clear()
    ;({ liftBootScreen } = await import('./bootScreen'))
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('spells the name one letter per panel and stays out of the accessibility tree', () => {
    const boot = html.match(/<div id="boot"([^>]*)>([\s\S]*?)<\/div>/)
    expect(boot[1]).toContain('aria-hidden="true"')
    expect(boot[2].match(/<span/g)).toHaveLength(11)
    expect(boot[2].replace(/<[^>]+>|\s/g, '')).toBe('OPENAGENTS')
  })

  it('uncovers the page by itself if the app never starts', () => {
    expect(html).toContain('animation: boot-failsafe')
  })

  it('lets the letters land on the first load, then removes the curtain', () => {
    const boot = mountCurtain(500)
    liftBootScreen()
    vi.advanceTimersByTime(1000)
    expect(boot).not.toHaveClass('is-done')
    vi.advanceTimersByTime(50)
    expect(boot).toHaveClass('is-done')
    vi.advanceTimersByTime(1100)
    expect(document.getElementById('boot')).toBeNull()
  })

  it('does not hold back later loads in the same session', () => {
    sessionStorage.setItem('oa_boot_seen', '1')
    const boot = mountCurtain(0)
    liftBootScreen()
    vi.advanceTimersByTime(0)
    expect(boot).toHaveClass('is-done')
  })

  it('does not wait when reduced motion leaves nothing animating', () => {
    const boot = mountCurtain(null)
    liftBootScreen()
    vi.advanceTimersByTime(0)
    expect(boot).toHaveClass('is-done')
  })
})
