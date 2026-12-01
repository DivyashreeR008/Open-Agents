import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ agents: [], globalKey: '' }))
const service = vi.hoisted(() => ({ createAutomation: vi.fn(), updateAutomation: vi.fn() }))

vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents: state.agents }) }))
vi.mock('../lib/useApiKey', () => ({ useApiKey: () => ({ apiKey: state.globalKey }) }))
vi.mock('../lib/automationsService', async (importOriginal) => ({
  ...(await importOriginal()),
  createAutomation: service.createAutomation,
  updateAutomation: service.updateAutomation,
}))

import CreateAutomationModal from './CreateAutomationModal'

const writer = {
  id: 'writer',
  name: 'Writer',
  description: 'Writes drafts',
  category: 'Content',
  provider: 'anthropic',
  inputs: [
    { id: 'topic', label: 'Topic', type: 'text', defaultValue: 'Releases' },
    { id: 'notes', label: 'Notes', type: 'textarea' },
    { id: 'snippet', label: 'Snippet', type: 'code' },
    { id: 'tags', label: 'Tags', type: 'multiselect', options: ['one', 'two'] },
    { id: 'tone', label: 'Tone', type: 'select' },
  ],
}
const analyst = {
  id: 'analyst',
  name: 'Analyst',
  description: 'Reads numbers',
  category: 'Finance',
  provider: 'any',
  inputs: [{ id: 'sheet', label: 'Sheet', type: 'text' }],
}
const saved = {
  id: 'auto_1',
  agentId: 'writer',
  name: 'Nightly draft',
  schedule: 'weekly',
  missedPolicy: 'skip',
  provider: 'anthropic',
  inputs: { topic: 'Roadmap' },
  hasKey: true,
  emailNotification: false,
  notificationEmail: '',
}

const handlers = () => ({ onClose: vi.fn(), onSuccess: vi.fn() })
const open = (props = {}) => {
  const callbacks = handlers()
  const view = render(<CreateAutomationModal isOpen {...callbacks} {...props} />)
  return { ...view, ...callbacks }
}
const field = (label) => screen.getByLabelText(label)
const type = (label, value) => fireEvent.change(field(label), { target: { value } })
const submit = () => fireEvent.submit(screen.getByRole('form'))
const fill = () => {
  type('anthropic API key', 'sk-test')
  type('Recipient email address', 'owner@example.com')
}

beforeEach(() => {
  state.agents = [writer, analyst]
  state.globalKey = ''
  service.createAutomation.mockReset().mockResolvedValue({})
  service.updateAutomation.mockReset().mockResolvedValue({})
})

describe('CreateAutomationModal in create mode', () => {
  it('prefills the first agent, its inputs, provider and model', () => {
    open()
    expect(field('Automation name')).toHaveValue('Writer Autopilot')
    expect(field('Topic')).toHaveValue('Releases')
    expect(field('Notes')).toHaveValue('')
    expect(field('Model provider')).toHaveValue('anthropic')
    expect(field('Model').value).toMatch(/claude/)
  })

  it('searches by name or category and shows the empty message', () => {
    open()
    type('Search agents', 'FINAN')
    expect(screen.getByRole('button', { name: /Analyst/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Writer/ })).not.toBeInTheDocument()
    type('Search agents', 'zzz')
    expect(screen.getByText(/No agents match/)).toBeInTheDocument()
  })

  it('reveals the remaining agents and starts over after a new search', () => {
    state.agents = Array.from({ length: 30 }, (_, i) => ({
      ...analyst,
      id: `a${i}`,
      name: `Bot ${i}`,
    }))
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Show 6 more of 30' }))
    expect(screen.queryByRole('button', { name: /more of/ })).not.toBeInTheDocument()
    type('Search agents', 'Bot')
    expect(screen.getByRole('button', { name: 'Show 6 more of 30' })).toBeInTheDocument()
  })

  it('resets inputs and provider when another agent is picked', () => {
    open()
    type('Notes', 'old')
    fireEvent.click(screen.getByRole('button', { name: /Analyst/ }))
    expect(field('Automation name')).toHaveValue('Analyst Autopilot')
    expect(field('Sheet')).toHaveValue('')
    expect(screen.queryByLabelText('Notes')).not.toBeInTheDocument()
    expect(field('Model provider')).toHaveValue('openai')
  })

  it('keeps a custom name when another agent is picked', () => {
    open()
    type('Automation name', 'Monday digest')
    fireEvent.click(screen.getByRole('button', { name: /Analyst/ }))
    expect(field('Automation name')).toHaveValue('Monday digest')
  })

  it('resets the model when the provider changes', () => {
    open()
    type('Model provider', 'openai')
    expect(field('Model').value).toMatch(/gpt/)
  })

  it('sends each input type in its documented shape', async () => {
    const { onClose, onSuccess } = open()
    type('Notes', 'long')
    type('Snippet', 'const a = 1')
    type('Tone', 'calm')
    fireEvent.click(screen.getByRole('button', { name: 'two' }))
    fill()
    submit()

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSuccess).toHaveBeenCalled()
    expect(service.createAutomation.mock.calls[0][0]).toMatchObject({
      agentId: 'writer',
      apiKey: 'sk-test',
      inputs: {
        topic: 'Releases',
        notes: 'long',
        snippet: 'const a = 1',
        tags: ['two'],
        tone: 'calm',
      },
    })
  })

  it.each([
    ['Please provide a name for this automation.', () => type('Automation name', '   ')],
    ['An API key is required', () => type('anthropic API key', '')],
    [
      'Please opt-in to encrypted key storage',
      () => fireEvent.click(screen.getByRole('checkbox', { name: /Explicit Opt-in/ })),
    ],
    ['Please enter a recipient email', () => type('Recipient email address', '')],
  ])('stays open with "%s"', (message, breakIt) => {
    const { onClose } = open()
    fill()
    breakIt()
    submit()
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(onClose).not.toHaveBeenCalled()
    expect(service.createAutomation).not.toHaveBeenCalled()
  })

  it('asks for an agent when none is available', () => {
    state.agents = []
    open()
    type('Automation name', 'Empty')
    submit()
    expect(screen.getByRole('alert')).toHaveTextContent('Please select an agent.')
  })

  it('stays usable after the service rejects', async () => {
    service.createAutomation.mockRejectedValue(new Error('Storage is full'))
    const { onClose } = open()
    fill()
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Storage is full')
    expect(screen.getByRole('button', { name: /Activate Autopilot/ })).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('blocks the button and the backdrop while saving', async () => {
    let finish
    service.createAutomation.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { onClose } = open()
    fill()
    submit()
    expect(screen.getByRole('button', { name: /Saving Automation/ })).toBeDisabled()
    fireEvent.click(screen.getByTestId('automation-backdrop'))
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => finish({}))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('labels the dialog, form and close control', () => {
    const { onClose } = open()
    const title = 'Schedule AI Agent Autopilot'
    const dialog = screen.getByRole('dialog', { name: title })
    expect(within(dialog).getByRole('form', { name: title })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByTestId('automation-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('CreateAutomationModal in edit mode', () => {
  it('keeps the saved values and shows the saved key marker', () => {
    open({ initialData: saved })
    expect(field('Automation name')).toHaveValue('Nightly draft')
    expect(field('Topic')).toHaveValue('Roadmap')
    expect(field(/if runs are missed/i)).toHaveValue('skip')
    expect(field('anthropic API key')).toHaveAttribute(
      'placeholder',
      expect.stringContaining('Key saved and encrypted')
    )
  })

  it('preserves the saved key even when a global key exists', async () => {
    state.globalKey = 'sk-global'
    const { onClose } = open({ initialData: saved })
    expect(field('anthropic API key')).toHaveValue('')
    submit()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const [id, changes] = service.updateAutomation.mock.calls[0]
    expect(id).toBe('auto_1')
    expect(changes.apiKey).toBeUndefined()
    expect(changes).toMatchObject({ name: 'Nightly draft', schedule: 'weekly' })
    expect(service.createAutomation).not.toHaveBeenCalled()
  })

  it('still offers the global key when nothing is saved', () => {
    state.globalKey = 'sk-global'
    open({ initialData: { ...saved, hasKey: false } })
    expect(field('anthropic API key')).toHaveValue('sk-global')
  })

  it('keeps the dialog and the error when an update fails', async () => {
    service.updateAutomation.mockRejectedValue(new Error('Not found'))
    const { onClose } = open({ initialData: saved })
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found')
    expect(screen.getByRole('button', { name: /Save Changes/ })).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()
  })
})
