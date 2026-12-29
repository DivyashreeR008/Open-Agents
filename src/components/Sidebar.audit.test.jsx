import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'sidebar-category-collapsed-state'
// The collection link, told apart from the Workflows link by its count.
// Its two saved ids do not resolve to the test agents, so both are announced unavailable.
const WORK = /Work\s*2\s*\(2 unavailable\)$/
const state = vi.hoisted(() => ({ agents: [], move: null }))

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents: state.agents }) }))
vi.mock('../lib/useCollections', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    useCollections: () => ({
      collections: [
        { id: original.DEFAULT_COLLECTION_ID, name: 'All Agents', agentIds: [] },
        { id: 'work', name: 'Work', agentIds: ['a', 'b'] },
      ],
      moveAgentToCollection: state.move,
    }),
  }
})

import Sidebar from './Sidebar'

const agent = (id, name, category, description = '') => ({
  id,
  name,
  category,
  description,
  icon: 'PenLine',
})

const mount = (path = '/agents', props = {}) => {
  const onClose = vi.fn()
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar open onClose={onClose} {...props} />
    </MemoryRouter>
  )
  return { ...view, onClose }
}
const search = (value) =>
  fireEvent.change(screen.getByLabelText('Search agents'), { target: { value } })
const category = (name) => screen.getByRole('button', { name: new RegExp(name) })
const drop = (target, agentId) =>
  fireEvent.drop(screen.getByRole('link', { name: target }), {
    dataTransfer: { getData: () => agentId },
  })

beforeEach(() => {
  localStorage.clear()
  state.agents = [
    agent('zed', 'Zed', 'Content Writing'),
    agent('amy', 'Amy', 'Content Writing'),
    agent('lab-1', 'Beta', 'Research', 'Reads papers'),
  ]
  state.move = vi.fn(() => ({ ok: true }))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Sidebar frame', () => {
  it('is off screen on mobile until opened, without an overlay', () => {
    const { container } = mount('/agents', { open: false })
    expect(container.querySelector('aside').className).toContain('-translate-x-full')
    expect(container.querySelector('.fixed.inset-0.z-30')).toBeNull()
  })

  it('closes from the overlay and from navigation', () => {
    const { container, onClose } = mount()
    fireEvent.click(container.querySelector('.fixed.inset-0.z-30'))
    fireEvent.click(screen.getByRole('link', { name: /Suites/ }))
    fireEvent.click(screen.getByRole('link', { name: /Feedback/ }))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('marks the active workspace link and keeps its id', () => {
    mount('/workflows')
    const link = screen.getByRole('link', { name: /Workflows/ })
    expect(link).toHaveAttribute('id', 'nav-workflows-link')
    expect(link).toHaveClass('rail-link-active')
    expect(screen.getByRole('link', { name: /Battle/ })).not.toHaveClass('rail-link-active')
  })

  it('shows collection counts and the active collection', () => {
    mount('/agents?collection=work')
    const work = screen.getByRole('link', { name: WORK })
    expect(work).toHaveAttribute('href', '/agents?collection=work')
    expect(work).toHaveClass('rail-link-active')
    expect(screen.getByRole('link', { name: /All agents/ })).not.toHaveClass('rail-link-active')
  })

  it.each(['GitHub', 'Contribute'])('opens %s safely in a new tab', (name) => {
    mount()
    const link = screen.getByRole('link', { name: new RegExp(`${name}.*new tab`) })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

describe('Sidebar categories', () => {
  it.each(['{bad', 'null', '[1]', '"text"', '7'])('ignores the stored value %s', (stored) => {
    localStorage.setItem(KEY, stored)
    mount()
    expect(category('Writing')).toHaveAttribute('aria-expanded', 'false')
  })

  it('restores the saved state and writes each toggle', () => {
    localStorage.setItem(KEY, JSON.stringify({ 'Content Writing': false }))
    mount()
    expect(category('Writing')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(category('Writing'))
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual({ 'Content Writing': true })
  })

  it('sorts categories and the agents inside them', () => {
    localStorage.setItem(KEY, JSON.stringify({ 'Content Writing': false }))
    mount()
    const names = screen.getAllByRole('button', { name: /Content Writing|Research/ })
    expect(names[0]).toHaveTextContent('Content Writing')
    expect(names[1]).toHaveTextContent('Research')
    const links = screen.getAllByTitle(/· Content Writing/)
    expect(links.map((link) => link.getAttribute('title'))).toEqual([
      'Amy · Content Writing',
      'Zed · Content Writing',
    ])
  })

  it('expands the active category and leaves another collapsed', () => {
    localStorage.setItem(KEY, JSON.stringify({ Research: true }))
    mount('/agent/amy')
    expect(category('Writing')).toHaveAttribute('aria-expanded', 'true')
    expect(category('Research')).toHaveAttribute('aria-expanded', 'false')
  })

  it('caps a category and links to the encoded full list', () => {
    state.agents = Array.from({ length: 13 }, (_, i) => agent(`n${i}`, `Agent ${i}`, 'Law & Tax'))
    localStorage.setItem(KEY, JSON.stringify({ 'Law & Tax': false }))
    mount()
    expect(screen.getAllByTitle(/· Law & Tax/)).toHaveLength(12)
    expect(screen.getByRole('link', { name: /View all 13/ })).toHaveAttribute(
      'href',
      '/agents?category=Law%20%26%20Tax'
    )
  })
})

describe('Sidebar search', () => {
  it.each(['bETA', 'papers', 'research', 'LAB-1'])('matches "%s"', (query) => {
    mount()
    search(query)
    expect(screen.getByTitle('Beta · Research')).toBeInTheDocument()
    expect(screen.queryByTitle('Amy · Content Writing')).not.toBeInTheDocument()
  })

  it('caps results and links to the encoded search only past the limit', () => {
    state.agents = Array.from({ length: 16 }, (_, i) => agent(`n${i}`, `A & B ${i}`, 'Writing'))
    mount()
    search('a & b')
    expect(screen.getAllByTitle(/· Writing/)).toHaveLength(15)
    expect(screen.getByRole('link', { name: /View all 16 matches/ })).toHaveAttribute(
      'href',
      '/agents?q=a%20%26%20b'
    )
    search('a & b 1')
    expect(screen.queryByRole('link', { name: /View all/ })).not.toBeInTheDocument()
  })

  it('shows the empty message with no category rows', () => {
    mount()
    search('nothing')
    expect(screen.getByText('no entries')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Writing/ })).not.toBeInTheDocument()
  })
})

describe('Sidebar drag and drop', () => {
  it('does nothing without an agent id', () => {
    mount()
    drop(WORK, '')
    expect(state.move).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('names the destination and clears the message after the timeout', () => {
    vi.useFakeTimers()
    mount()
    drop(WORK, 'amy')
    expect(state.move).toHaveBeenCalledWith('amy', 'work')
    expect(screen.getByRole('status')).toHaveTextContent('Moved to Work.')
    act(() => vi.advanceTimersByTime(2200))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows the service error', () => {
    state.move = vi.fn(() => ({ ok: false, error: 'Collection not found.' }))
    mount()
    drop(WORK, 'amy')
    expect(screen.getByRole('status')).toHaveTextContent('Collection not found.')
  })

  it('gives a second message its full time', () => {
    vi.useFakeTimers()
    mount()
    drop(WORK, 'amy')
    act(() => vi.advanceTimersByTime(2000))
    drop(WORK, 'zed')
    act(() => vi.advanceTimersByTime(500))
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1700))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('leaves no timer behind on unmount', () => {
    vi.useFakeTimers()
    const { unmount } = mount()
    drop(WORK, 'amy')
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
