import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ApiKeyInfo from './ApiKeyInfo'

const url = 'https://platform.openai.com/api-keys'

const setup = (provider = 'OpenAI') => {
  const onOuterKey = vi.fn()
  render(
    <div onKeyDown={onOuterKey}>
      <ApiKeyInfo provider={provider} url={url} />
      <button type="button">outside</button>
    </div>
  )
  const trigger = screen.getByRole('button', { name: `${provider} API key help` })
  const link = screen.getByRole('link', { name: new RegExp(`${provider} dashboard`) })
  const panel = document.getElementById(trigger.getAttribute('aria-controls'))
  return { trigger, link, panel, onOuterKey }
}

const focus = (element) => act(() => element.focus())
const escape = () => fireEvent.keyDown(document.activeElement, { key: 'Escape' })
const shown = (panel) => panel.className.includes('group-focus-within:block')

describe('ApiKeyInfo disclosure', () => {
  it('ties the trigger to the panel that holds the guidance and link', () => {
    const { trigger, link, panel } = setup()
    expect(panel).toContainElement(link)
    expect(panel).toHaveTextContent('Get your OpenAI API key')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens on pointer hover and closes when the pointer leaves', () => {
    const { trigger } = setup()
    fireEvent.mouseEnter(trigger.parentElement)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    fireEvent.mouseLeave(trigger.parentElement)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('stays open while focus moves to the link and closes after focus leaves', () => {
    const { trigger, link } = setup()
    focus(trigger)
    focus(link)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    focus(screen.getByRole('button', { name: 'outside' }))
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes on Escape, returns focus and keeps the key from parents', () => {
    const { trigger, link, panel, onOuterKey } = setup()
    focus(trigger)
    focus(link)
    escape()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(shown(panel)).toBe(false)
    expect(onOuterKey).not.toHaveBeenCalled()
  })

  it('lets the next Escape through once it is closed', () => {
    const { trigger, onOuterKey } = setup()
    focus(trigger)
    escape()
    escape()
    expect(onOuterKey).toHaveBeenCalledTimes(1)
  })

  it('closes a hover panel on Escape without moving focus', () => {
    const { trigger, panel } = setup()
    const outside = screen.getByRole('button', { name: 'outside' })
    focus(outside)
    fireEvent.mouseEnter(trigger.parentElement)
    escape()
    expect(outside).toHaveFocus()
    expect(shown(panel)).toBe(false)
  })

  it('reopens on click and on the next visit', () => {
    const { trigger, panel } = setup()
    focus(trigger)
    escape()
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    escape()
    focus(screen.getByRole('button', { name: 'outside' }))
    expect(shown(panel)).toBe(true)
  })

  it('wraps a long provider name inside a narrow screen', () => {
    const name = 'AVeryLongProviderName'.repeat(4)
    const { link, panel } = setup(name)
    expect(link).toHaveAttribute('href', url)
    expect(panel.className).toContain('max-w-[calc(100vw-2rem)]')
    expect(panel.className).toContain('break-words')
  })
})
