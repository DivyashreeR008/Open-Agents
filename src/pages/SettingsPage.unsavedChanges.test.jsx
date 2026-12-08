import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsPage from './SettingsPage'
import { getGlobalKeys, saveGlobalKeys } from '../lib/globalKeys'

const { clearAutomationKeys } = vi.hoisted(() => ({
  clearAutomationKeys: vi.fn(),
}))

vi.mock('../lib/automationsService', () => ({ clearAutomationKeys }))

let navigate
function Capture() {
  navigate = useNavigate()
  return null
}

function Shell() {
  return (
    <>
      <Capture />
      <Link to="/agents">Agents link</Link>
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/agents" element={<p>Agents page</p>} />
        <Route path="/other" element={<p>Other page</p>} />
      </Routes>
    </>
  )
}

function renderSettings() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <Shell />
    </MemoryRouter>
  )
}

const openaiField = () => screen.getByLabelText('OpenAI API key')
const type = (value) => fireEvent.change(openaiField(), { target: { value } })
const marker = () => screen.queryByText('Unsaved changes')

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  clearAutomationKeys.mockReset()
  clearAutomationKeys.mockResolvedValue(0)
})

describe('Settings unsaved changes marker', () => {
  it('is hidden until a key is edited and gone again after saving', () => {
    renderSettings()
    expect(marker()).not.toBeInTheDocument()

    type('sk-draft')
    expect(marker()).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))
    expect(marker()).not.toBeInTheDocument()
    expect(getGlobalKeys().openai).toBe('sk-draft')
  })

  it('is hidden again when the text is changed back to the stored value', () => {
    saveGlobalKeys({ openai: 'sk-stored' })
    renderSettings()
    expect(marker()).not.toBeInTheDocument()

    type('sk-stored-changed')
    expect(marker()).toBeInTheDocument()

    type('sk-stored')
    expect(marker()).not.toBeInTheDocument()
  })

  it('does not treat a stored key as an edit and clears with the key', async () => {
    saveGlobalKeys({ openai: 'sk-stored' })
    renderSettings()
    expect(marker()).not.toBeInTheDocument()

    type('sk-other')
    fireEvent.click(screen.getByRole('button', { name: 'Clear OpenAI key' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, clear OpenAI key' }))
    await waitFor(() => expect(clearAutomationKeys).toHaveBeenCalled())
    expect(marker()).not.toBeInTheDocument()
  })

  it('keeps a field that could not be stored marked as unsaved', () => {
    renderSettings()
    type('sk-draft')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))
    setItem.mockRestore()

    expect(marker()).toBeInTheDocument()
    expect(getGlobalKeys().openai).toBe('')
  })

  it('gives the Save Keys button the same accessible name while dirty', () => {
    renderSettings()
    type('sk-draft')
    expect(screen.getByRole('button', { name: 'Save Keys' })).toBeInTheDocument()
  })
})

describe('Settings leave guard', () => {
  it('leaves straight away when nothing was edited', () => {
    renderSettings()
    fireEvent.click(screen.getByRole('link', { name: 'Agents link' }))
    expect(screen.getByText('Agents page')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('asks before following a link and keeps the draft when the user stays', () => {
    renderSettings()
    type('sk-draft')
    fireEvent.click(screen.getByRole('link', { name: 'Agents link' }))

    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Leave without saving?')
    expect(dialog).toHaveTextContent('OpenAI key')
    expect(screen.queryByText('Agents page')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Agents page')).not.toBeInTheDocument()
    expect(openaiField()).toHaveValue('sk-draft')
    expect(marker()).toBeInTheDocument()
  })

  it('Escape in the dialog means stay', () => {
    renderSettings()
    type('sk-draft')
    fireEvent.click(screen.getByRole('link', { name: 'Agents link' }))
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(openaiField()).toHaveValue('sk-draft')
  })

  it('leaves and discards the draft when the user confirms, without storing it', () => {
    renderSettings()
    type('sk-draft')
    fireEvent.click(screen.getByRole('link', { name: 'Agents link' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }))

    expect(screen.getByText('Agents page')).toBeInTheDocument()
    expect(getGlobalKeys().openai).toBe('')
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('sk-draft')
  })

  it('also guards navigate() calls such as the command palette and nav search', () => {
    renderSettings()
    type('sk-draft')
    act(() => navigate('/other'))

    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.queryByText('Other page')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }))
    expect(screen.getByText('Other page')).toBeInTheDocument()
  })

  it('does not ask after the draft was saved', () => {
    renderSettings()
    type('sk-draft')
    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))
    fireEvent.click(screen.getByRole('link', { name: 'Agents link' }))

    expect(screen.getByText('Agents page')).toBeInTheDocument()
  })

  it('lists every provider with an unsaved key', () => {
    renderSettings()
    type('sk-draft')
    fireEvent.change(screen.getByLabelText('Anthropic API key'), { target: { value: 'sk-ant' } })
    fireEvent.click(screen.getByRole('link', { name: 'Agents link' }))

    expect(screen.getByRole('alertdialog')).toHaveTextContent('OpenAI, Anthropic keys')
  })
})

describe('Settings tab close guard', () => {
  const fireBeforeUnload = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event
  }

  it('asks the browser to confirm only while there are unsaved changes', () => {
    renderSettings()
    expect(fireBeforeUnload().defaultPrevented).toBe(false)

    type('sk-draft')
    expect(fireBeforeUnload().defaultPrevented).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Save Keys' }))
    expect(fireBeforeUnload().defaultPrevented).toBe(false)
  })

  it('removes the listener when the page unmounts', () => {
    const { unmount } = renderSettings()
    type('sk-draft')
    unmount()
    expect(fireBeforeUnload().defaultPrevented).toBe(false)
  })
})

describe('Settings back and forward buttons', () => {
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)))

  function renderBrowser() {
    window.history.replaceState(null, '', '/agents')
    render(
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    )
    act(() => navigate('/settings'))
  }

  it('holds the browser back button while dirty and goes back once confirmed', async () => {
    renderBrowser()
    expect(openaiField()).toBeInTheDocument()
    type('sk-draft')

    act(() => window.history.back())
    await waitFor(() => expect(screen.getByRole('alertdialog')).toBeInTheDocument())
    await settle()
    expect(window.location.pathname).toBe('/settings')
    expect(openaiField()).toHaveValue('sk-draft')

    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }))
    await waitFor(() => expect(screen.getByText('Agents page')).toBeInTheDocument())
    expect(window.location.pathname).toBe('/agents')
  })

  it('stays on the page when the user keeps editing', async () => {
    renderBrowser()
    type('sk-draft')

    act(() => window.history.back())
    await waitFor(() => expect(screen.getByRole('alertdialog')).toBeInTheDocument())
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))

    expect(window.location.pathname).toBe('/settings')
    expect(openaiField()).toHaveValue('sk-draft')
  })

  it('goes back without asking when nothing is unsaved', async () => {
    renderBrowser()
    act(() => window.history.back())
    await waitFor(() => expect(screen.getByText('Agents page')).toBeInTheDocument())
  })
})
