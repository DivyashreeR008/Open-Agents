import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CollectionPicker from './CollectionPicker'
import { setCollectionPickerDraft } from '../lib/collectionPickerDraft'

const field = () => screen.getByLabelText(/New collection name/i)

beforeEach(() => {
  localStorage.clear()
  setCollectionPickerDraft('')
})

describe('CollectionPicker Escape key', () => {
  it('clears typed text and keeps the dialog open', async () => {
    const onClose = vi.fn()
    render(<CollectionPicker agentId="a1" onClose={onClose} />)
    await userEvent.type(field(), 'Research')
    expect(field()).toHaveValue('Research')

    await userEvent.keyboard('{Escape}')

    expect(field()).toHaveValue('')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: /Add to collection/i })).toBeInTheDocument()
    expect(field()).toHaveFocus()
  })

  it('closes on the next Escape once the field is empty', async () => {
    const onClose = vi.fn()
    render(<CollectionPicker agentId="a1" onClose={onClose} />)
    await userEvent.type(field(), 'Research')

    await userEvent.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes on Escape when the field was never typed in', async () => {
    const onClose = vi.fn()
    render(<CollectionPicker agentId="a1" onClose={onClose} />)

    await userEvent.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes on Escape when focus is outside the field, even with text typed', async () => {
    const onClose = vi.fn()
    render(<CollectionPicker agentId="a1" onClose={onClose} />)
    await userEvent.type(field(), 'Research')
    screen.getByRole('button', { name: /close dialog/i }).focus()

    fireEvent.keyDown(window, { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('treats a whitespace-only field as text to clear first', async () => {
    const onClose = vi.fn()
    render(<CollectionPicker agentId="a1" onClose={onClose} />)
    await userEvent.type(field(), '   ')

    await userEvent.keyboard('{Escape}')

    expect(field()).toHaveValue('')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('still creates a collection with text typed after an Escape clear', async () => {
    const onClose = vi.fn()
    render(<CollectionPicker agentId="a1" onClose={onClose} />)
    await userEvent.type(field(), 'Wrong')
    await userEvent.keyboard('{Escape}')
    await userEvent.type(field(), 'Right')
    await userEvent.click(screen.getByRole('button', { name: /create/i }))

    expect(screen.getByText('Added to Right.')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
