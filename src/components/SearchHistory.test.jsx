import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SearchHistory from './SearchHistory'

const createHistory = (overrides = {}) => ({
  entries: [
    {
      id: 'catalogue-1',
      surface: 'catalogue',
      query: 'React',
      scope: 'category=Engineering&q=React',
      view: 'grid',
    },
    {
      id: 'palette-1',
      surface: 'palette',
      query: 'JavaScript',
      scope: '',
      view: 'index',
    },
  ],
  error: '',
  remove: vi.fn(() => true),
  clear: vi.fn(() => true),
  ...overrides,
})

describe('SearchHistory', () => {
  it('filters entries by surface and displays the correct count', () => {
    const history = createHistory()

    const { rerender } = render(
      <SearchHistory history={history} surface="catalogue" onRecall={vi.fn()} />
    )

    expect(screen.getByText('Recent searches (1)')).toBeTruthy()
    expect(screen.getByText('React')).toBeTruthy()
    expect(screen.queryByText('JavaScript')).toBeNull()

    rerender(<SearchHistory history={history} surface="palette" onRecall={vi.fn()} />)

    expect(screen.getByText('Recent searches (1)')).toBeTruthy()
    expect(screen.getByText('JavaScript')).toBeTruthy()
    expect(screen.queryByText('React')).toBeNull()
  })

  it('displays catalogue scope and view mode', () => {
    const history = createHistory()

    render(<SearchHistory history={history} surface="catalogue" onRecall={vi.fn()} />)

    expect(screen.getByText(/category: Engineering/)).toBeTruthy()
    expect(screen.getByText(/grid view/)).toBeTruthy()
  })

  it('calls onRecall with the selected entry', () => {
    const history = createHistory()
    const onRecall = vi.fn()
    const entry = history.entries[0]

    render(<SearchHistory history={history} surface="catalogue" onRecall={onRecall} />)

    fireEvent.click(screen.getByText('React').closest('button'))

    expect(onRecall).toHaveBeenCalledWith(entry)
  })

  it('removes an entry and restores focus to the summary', () => {
    const history = createHistory()

    render(<SearchHistory history={history} surface="catalogue" onRecall={vi.fn()} />)

    const summary = screen.getByText('Recent searches (1)')
    const removeButton = screen.getByRole('button', {
      name: /Remove search React/,
    })

    fireEvent.click(removeButton)

    expect(history.remove).toHaveBeenCalledWith('catalogue-1')
    expect(summary).toHaveFocus()
  })

  it('does not restore focus when removal fails', () => {
    const history = createHistory({
      remove: vi.fn(() => false),
    })

    render(<SearchHistory history={history} surface="catalogue" onRecall={vi.fn()} />)

    const removeButton = screen.getByRole('button', {
      name: /Remove search React/,
    })

    fireEvent.click(removeButton)

    expect(history.remove).toHaveBeenCalledWith('catalogue-1')
  })

  it('clears all history and restores focus to the summary', () => {
    const history = createHistory()

    render(<SearchHistory history={history} surface="catalogue" onRecall={vi.fn()} />)

    const summary = screen.getByText('Recent searches (1)')

    fireEvent.click(screen.getByRole('button', { name: /Clear all remembered searches/ }))

    expect(history.clear).toHaveBeenCalledOnce()
    expect(summary).toHaveFocus()
  })

  it('displays history errors as an alert', () => {
    const history = createHistory({
      error: 'Search history could not be read.',
    })

    render(<SearchHistory history={history} surface="catalogue" onRecall={vi.fn()} />)

    expect(screen.getByRole('alert').textContent).toContain('Search history could not be read.')
  })

  it('displays an empty state when no entries match the surface', () => {
    const history = createHistory({
      entries: [],
    })

    render(<SearchHistory history={history} surface="catalogue" onRecall={vi.fn()} />)

    expect(screen.getByText('Recent searches (0)')).toBeTruthy()
    expect(screen.getByText('No remembered searches here yet.')).toBeTruthy()
  })
})
