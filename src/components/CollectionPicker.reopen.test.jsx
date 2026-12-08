import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CollectionPicker from './CollectionPicker'
import { getCollectionPickerDraft, setCollectionPickerDraft } from '../lib/collectionPickerDraft'

const field = () => screen.getByLabelText(/New collection name/i)

beforeEach(() => {
  localStorage.clear()
  setCollectionPickerDraft('')
})

describe('CollectionPicker reopening', () => {
  it('brings back a name that was typed but not created', async () => {
    const first = render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)
    await userEvent.type(field(), 'Research')
    first.unmount()

    render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)

    expect(field()).toHaveValue('Research')
  })

  it('keeps the name when the dialog is closed with the close button', async () => {
    const onClose = vi.fn()
    const first = render(<CollectionPicker agentId="a1" onClose={onClose} />)
    await userEvent.type(field(), 'Research')
    await userEvent.click(screen.getByRole('button', { name: /close dialog/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
    first.unmount()

    render(<CollectionPicker agentId="a2" onClose={vi.fn()} />)

    expect(field()).toHaveValue('Research')
  })

  it('does not bring back text that Escape cleared', async () => {
    const first = render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)
    await userEvent.type(field(), 'Research')
    await userEvent.keyboard('{Escape}')
    first.unmount()

    render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)

    expect(field()).toHaveValue('')
  })

  it('does not bring back a name that was created', async () => {
    const first = render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)
    await userEvent.type(field(), 'Research')
    await userEvent.click(screen.getByRole('button', { name: /create/i }))
    expect(screen.getByText('Added to Research.')).toBeInTheDocument()
    first.unmount()

    render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)

    expect(field()).toHaveValue('')
  })

  it('starts empty when nothing was typed before', () => {
    render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)

    expect(field()).toHaveValue('')
  })

  it('keeps the remembered name in memory only', async () => {
    const first = render(<CollectionPicker agentId="a1" onClose={vi.fn()} />)
    await userEvent.type(field(), 'Research')
    first.unmount()

    expect(getCollectionPickerDraft()).toBe('Research')
    expect(JSON.stringify({ ...localStorage })).not.toContain('Research')
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('Research')
  })
})
