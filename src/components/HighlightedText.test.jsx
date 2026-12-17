import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import HighlightedText from './HighlightedText'

describe('HighlightedText', () => {
  it('returns plain text when there is no query', () => {
    const { container } = render(<HighlightedText text="Alpha Agent" query="" />)

    expect(container).toHaveTextContent('Alpha Agent')
    expect(container.querySelector('mark')).toBeNull()
  })

  it('marks every case-insensitive occurrence and preserves the original casing', () => {
    const { container } = render(<HighlightedText text="Agent agent AGENT" query="agent" />)
    const marks = [...container.querySelectorAll('mark')]

    expect(marks.map((mark) => mark.textContent)).toEqual(['Agent', 'agent', 'AGENT'])
  })

  it('treats regular-expression characters as literal text', () => {
    const { container, rerender } = render(
      <HighlightedText text="C++ Helper and C++ Tools" query="C++" />
    )
    expect([...container.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      'C++',
      'C++',
    ])

    rerender(<HighlightedText text="Fn(a) and (b)" query="(" />)
    expect([...container.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      '(',
      '(',
    ])

    rerender(<HighlightedText text="*bold* and *italic*" query="*" />)
    expect([...container.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      '*',
      '*',
      '*',
      '*',
    ])
    expect(container).toHaveTextContent('*bold* and *italic*')
  })

  it('merges overlapping terms without nesting mark elements', () => {
    const { container } = render(
      <HighlightedText text="React Action Runner" query={['react', 'act']} />
    )
    const marks = [...container.querySelectorAll('mark')]

    expect(marks.map((mark) => mark.textContent)).toEqual(['React', 'Act'])
    expect(container.querySelector('mark mark')).toBeNull()
    expect(container).toHaveTextContent('React Action Runner')

    const { container: overlapContainer } = render(
      <HighlightedText text="Code Review Assistant" query={['code', 'code review', 'review']} />
    )
    const overlapMarks = [...overlapContainer.querySelectorAll('mark')]
    expect(overlapMarks.map((mark) => mark.textContent)).toEqual(['Code Review'])
    expect(overlapContainer.querySelector('mark mark')).toBeNull()
  })

  it('preserves text accurately when Unicode case-folding changes string length', () => {
    const { container } = render(<HighlightedText text="İ Agent Helper" query="agent" />)
    const marks = [...container.querySelectorAll('mark')]

    expect(marks.map((mark) => mark.textContent)).toEqual(['Agent'])
    expect(container).toHaveTextContent('İ Agent Helper')
  })

  it('does not alter text when the query is absent', () => {
    const { container } = render(<HighlightedText text="Alpha Agent" query="missing" />)

    expect(container).toHaveTextContent('Alpha Agent')
    expect(container.querySelector('mark')).toBeNull()
  })
})
